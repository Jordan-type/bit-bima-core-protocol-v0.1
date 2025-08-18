// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/security/Pausable.sol";
import {IRiskPool} from "./interfaces/IRiskPool.sol";
import {IPolicyManager} from "./interfaces/IPolicyManager.sol";

/**
 * @title ClaimManager
 * @notice Handles claim submission & processing; pays out from RiskPool in the policy's token.
 */
contract ClaimManager is ReentrancyGuard, Ownable, Pausable {
    enum ClaimStatus { PENDING, APPROVED, REJECTED, PAID }
    enum PolicyStatus { ACTIVE, EXPIRED, CANCELLED, SUSPENDED } // must match PolicyManager order

    struct Claim {
        uint256 claimId;
        uint256 policyId;
        address claimant;
        uint256 claimAmount;
        uint256 approvedAmount;
        ClaimStatus status;
        uint256 submissionDate;
        uint256 processedDate;
        string ipfsDocuments; // IPFS hash
        string description;
    }

    IRiskPool public riskPool;
    IPolicyManager public policyManager;

    uint256 private _claimIdCounter;
    mapping(uint256 => Claim) public claims;
    mapping(uint256 => uint256[]) public policyClaims;
    mapping(address => bool) public authorizedDoctors;

    event ClaimSubmitted(uint256 indexed claimId, uint256 indexed policyId, address indexed claimant, uint256 amount);
    event ClaimProcessed(uint256 indexed claimId, ClaimStatus status, uint256 approvedAmount);
    event DoctorAuthorized(address indexed doctor, bool authorized);
    event ManagersSet(address policyManager, address riskPool);

    modifier onlyAuthorized() {
        require(msg.sender == owner() || authorizedDoctors[msg.sender], "not authorized");
        _;
    }

    constructor(address owner_) {
        _transferOwnership(owner_);
    }

    function setManagers(address _policyManager, address _riskPool) external onlyOwner {
        policyManager = IPolicyManager(_policyManager);
        riskPool = IRiskPool(_riskPool);
        emit ManagersSet(_policyManager, _riskPool);
    }

    function authorizeDoctor(address doctor, bool ok) external onlyOwner {
        authorizedDoctors[doctor] = ok;
        emit DoctorAuthorized(doctor, ok);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    function submitClaim(
        uint256 _policyId,
        uint256 _claimAmount,
        string calldata _ipfsDocuments,
        string calldata _description
    ) external nonReentrant whenNotPaused {
        require(policyManager.isPolicyValid(_policyId), "policy invalid");

        (address policyholder, uint8 pStatus) = _holderAndStatus(_policyId);

        require(policyholder == msg.sender, "not holder");
        require(pStatus == uint8(PolicyStatus.ACTIVE), "policy inactive");
        require(_claimAmount > 0, "amount=0");

        _claimIdCounter++;
        uint256 newId = _claimIdCounter;

        claims[newId] = Claim({
            claimId: newId,
            policyId: _policyId,
            claimant: msg.sender,
            claimAmount: _claimAmount,
            approvedAmount: 0,
            status: ClaimStatus.PENDING,
            submissionDate: block.timestamp,
            processedDate: 0,
            ipfsDocuments: _ipfsDocuments,
            description: _description
        });

        policyClaims[_policyId].push(newId);
        emit ClaimSubmitted(newId, _policyId, msg.sender, _claimAmount);
    }

    function processClaim(
        uint256 _claimId,
        ClaimStatus _status,
        uint256 _approvedAmount
    ) external nonReentrant onlyAuthorized whenNotPaused {
        require(_claimId > 0 && _claimId <= _claimIdCounter, "bad id");
        Claim storage cl = claims[_claimId];
        require(cl.status == ClaimStatus.PENDING, "processed");

        (address policyholder, uint8 pStatus) = _holderAndStatus(cl.policyId);
        require(pStatus == uint8(PolicyStatus.ACTIVE), "policy inactive");
        require(policyholder == cl.claimant, "claimant mismatch");

        if (_status != ClaimStatus.APPROVED) {
            cl.status = _status;
            cl.processedDate = block.timestamp;
            emit ClaimProcessed(_claimId, cl.status, cl.approvedAmount);
            return;
        }

        require(_approvedAmount > 0, "approved=0");
        require(_approvedAmount <= cl.claimAmount, "approved>claim");

        // Read only what we need for payout, keep scope small
        (address token, uint256 coverageAmount, uint256 deductible, uint256 claimsUsed) = _payData(cl.policyId);

        uint256 remaining = coverageAmount > claimsUsed ? (coverageAmount - claimsUsed) : 0;
        uint256 payout = _approvedAmount > deductible ? (_approvedAmount - deductible) : 0;
        if (payout > remaining) payout = remaining;

        cl.approvedAmount = payout;

        if (payout == 0) {
            cl.status = ClaimStatus.REJECTED;
            cl.processedDate = block.timestamp;
            emit ClaimProcessed(_claimId, cl.status, cl.approvedAmount);
            return;
        }

        cl.status = ClaimStatus.APPROVED;
        policyManager.consumeCoverage(cl.policyId, payout);
        // keep very few values live here:
        riskPool.payout(token, cl.claimant, payout, _claimId);
        cl.status = ClaimStatus.PAID;

        cl.processedDate = block.timestamp;
        emit ClaimProcessed(_claimId, cl.status, cl.approvedAmount);
    }

    // ---- tiny helpers to keep stack small ----

    function _holderAndStatus(uint256 policyId) internal view returns (address policyholder, uint8 status_) {
        (
            , /*id*/
            policyholder,
            , /*planType*/
            , /*paymentType*/
            , /*token*/
            , /*coverage*/
            , /*deductible*/
            , /*premium*/
            , /*start*/
            , /*end*/
            , /*last*/
            status_,
            , /*ipfs*/
            , /*totalPaid*/
            /*claimsUsed*/
        ) = policyManager.policies(policyId);
    }

    function _payData(uint256 policyId)
        internal
        view
        returns (address token, uint256 coverageAmount, uint256 deductible, uint256 claimsUsed)
    {
        (
            , /*id*/
            , /*policyholder*/
            , /*planType*/
            , /*paymentType*/
            token,
            coverageAmount,
            deductible,
            , /*premium*/
            , /*start*/
            , /*end*/
            , /*last*/
            , /*status*/
            , /*ipfs*/
            , /*totalPaid*/
            claimsUsed
        ) = policyManager.policies(policyId);
    }

    function getPolicyClaims(uint256 policyId) external view returns (uint256[] memory) {
        return policyClaims[policyId];
    }

    function getTotalClaims() external view returns (uint256) { return _claimIdCounter; }
}
