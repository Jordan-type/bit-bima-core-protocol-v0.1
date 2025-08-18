// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/security/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IRiskPool} from "./interfaces/IRiskPool.sol";

/**
 * @title PolicyManager
 * @notice Sells/renews health insurance policies using ERC-20 stablecoins (e.g., cUSD/cEUR).
 *         Funds are forwarded to the RiskPoolTreasury contract.
 */
contract PolicyManager is ReentrancyGuard, Ownable, Pausable {
    using SafeERC20 for IERC20;

    enum PlanType { BASIC, PREMIUM, PLATINUM }
    enum PolicyStatus { ACTIVE, EXPIRED, CANCELLED, SUSPENDED }
    enum PaymentType { ONE_TIME, MONTHLY }

    struct InsurancePlan {
        PlanType planType;
        uint256 oneTimePrice;    // 18 decimals
        uint256 monthlyPrice;    // 18 decimals
        uint256 coverageAmount;  // 18 decimals
        uint256 deductible;      // 18 decimals
        string ipfsHash;         // IPFS hash of the plan details
        bool isActive;
    }

    struct Policy {
        uint256 policyId;
        address policyholder;
        PlanType planType;
        PaymentType paymentType;
        address paymentToken;
        uint256 coverageAmount;
        uint256 deductible;
        uint256 premium;
        uint256 startDate;
        uint256 endDate;
        uint256 lastPaymentDate;
        PolicyStatus status;
        string ipfsMetadata;
        uint256 totalPaid;
        uint256 claimsUsed;
    }

    uint256 private _policyIdCounter;
    mapping(PlanType => InsurancePlan) public insurancePlans;
    mapping(uint256 => Policy) public policies;
    mapping(address => uint256[]) public userPolicies;
    mapping(address => bool) public acceptedTokens;

    IRiskPool public riskPool;
    address public claimManager;

    event RiskPoolSet(address pool);
    event ClaimManagerSet(address claimManager);
    event PlanCreated(PlanType planType, uint256 oneTimePrice, uint256 monthlyPrice, uint256 coverageAmount);
    event PolicyPurchased(uint256 indexed policyId, address indexed policyholder, PlanType planType, PaymentType paymentType, address token, uint256 premium);
    event PremiumPaid(uint256 indexed policyId, address indexed policyholder, address token, uint256 amount, uint256 timestamp);
    event TokenWhitelisted(address token, bool enabled);
    event PolicyCancelled(uint256 indexed policyId, address indexed by);

    modifier onlyClaimManager() {
        require(msg.sender == claimManager, "not claim manager");
        _;
    }

    // OZ v4/v5 compatible owner init
    constructor(address owner_) {
        _transferOwnership(owner_);
        _initializeDefaultPlans();
    }

    function _initializeDefaultPlans() internal {
        insurancePlans[PlanType.BASIC] = InsurancePlan({
            planType: PlanType.BASIC,
            oneTimePrice: 100e18,
            monthlyPrice: 10e18,
            coverageAmount: 10000e18,
            deductible: 50e18,
            ipfsHash: "",
            isActive: true
        });
        insurancePlans[PlanType.PREMIUM] = InsurancePlan({
            planType: PlanType.PREMIUM,
            oneTimePrice: 250e18,
            monthlyPrice: 25e18,
            coverageAmount: 25000e18,
            deductible: 25e18,
            ipfsHash: "",
            isActive: true
        });
        insurancePlans[PlanType.PLATINUM] = InsurancePlan({
            planType: PlanType.PLATINUM,
            oneTimePrice: 500e18,
            monthlyPrice: 50e18,
            coverageAmount: 50000e18,
            deductible: 10e18,
            ipfsHash: "",
            isActive: true
        });
    }

    // --- Admin ---
    function setRiskPool(address _pool) external onlyOwner {
        require(_pool != address(0), "zero");
        riskPool = IRiskPool(_pool);
        emit RiskPoolSet(_pool);
    }

    function setClaimManager(address _cm) external onlyOwner {
        claimManager = _cm;
        emit ClaimManagerSet(_cm);
    }

    function whitelistToken(address token, bool enabled) external onlyOwner {
        acceptedTokens[token] = enabled;
        emit TokenWhitelisted(token, enabled);
    }

    function updateInsurancePlan(
        PlanType _planType,
        uint256 _oneTimePrice,
        uint256 _monthlyPrice,
        uint256 _coverageAmount,
        uint256 _deductible
    ) external onlyOwner {
        InsurancePlan storage plan = insurancePlans[_planType];
        plan.oneTimePrice = _oneTimePrice;
        plan.monthlyPrice = _monthlyPrice;
        plan.coverageAmount = _coverageAmount;
        plan.deductible = _deductible;
        emit PlanCreated(_planType, _oneTimePrice, _monthlyPrice, _coverageAmount);
    }

    function updatePlanMetadata(PlanType _planType, string memory _ipfsHash) external onlyOwner {
        insurancePlans[_planType].ipfsHash = _ipfsHash;
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // --- Purchase/Renew ---
    function purchasePolicy(
        PlanType _planType,
        PaymentType _paymentType,
        address _token,
        string calldata _ipfsMetadata
    ) external nonReentrant whenNotPaused {
        require(address(riskPool) != address(0), "pool not set");
        require(acceptedTokens[_token], "token not accepted");

        InsurancePlan memory plan = insurancePlans[_planType];
        require(plan.isActive, "plan inactive");

        uint256 requiredPayment = _paymentType == PaymentType.ONE_TIME ? plan.oneTimePrice : plan.monthlyPrice;
        uint256 policyDuration  = _paymentType == PaymentType.ONE_TIME ? 365 days : 30 days;

        IERC20(_token).safeTransferFrom(msg.sender, address(this), requiredPayment);
        IERC20(_token).safeTransfer(address(riskPool), requiredPayment);
        riskPool.notifyPremium(_token, msg.sender, requiredPayment, _policyIdCounter + 1);

        _policyIdCounter++;
        uint256 newPolicyId = _policyIdCounter;

        policies[newPolicyId] = Policy({
            policyId: newPolicyId,
            policyholder: msg.sender,
            planType: _planType,
            paymentType: _paymentType,
            paymentToken: _token,
            coverageAmount: plan.coverageAmount,
            deductible: plan.deductible,
            premium: requiredPayment,
            startDate: block.timestamp,
            endDate: block.timestamp + policyDuration,
            lastPaymentDate: block.timestamp,
            status: PolicyStatus.ACTIVE,
            ipfsMetadata: _ipfsMetadata,
            totalPaid: requiredPayment,
            claimsUsed: 0
        });

        userPolicies[msg.sender].push(newPolicyId);
        emit PolicyPurchased(newPolicyId, msg.sender, _planType, _paymentType, _token, requiredPayment);
        emit PremiumPaid(newPolicyId, msg.sender, _token, requiredPayment, block.timestamp);
    }

    function payMonthlyPremium(uint256 _policyId) external nonReentrant whenNotPaused {
        Policy storage policy = policies[_policyId];
        require(policy.policyholder == msg.sender, "not holder");
        require(policy.status == PolicyStatus.ACTIVE, "not active");
        require(policy.paymentType == PaymentType.MONTHLY, "not monthly");
        require(block.timestamp > policy.endDate, "not due");

        InsurancePlan memory plan = insurancePlans[policy.planType];
        uint256 due = plan.monthlyPrice;

        IERC20(policy.paymentToken).safeTransferFrom(msg.sender, address(this), due);
        IERC20(policy.paymentToken).safeTransfer(address(riskPool), due);
        riskPool.notifyPremium(policy.paymentToken, msg.sender, due, _policyId);

        policy.endDate = block.timestamp + 30 days;
        policy.lastPaymentDate = block.timestamp;
        policy.totalPaid += due;

        emit PremiumPaid(_policyId, msg.sender, policy.paymentToken, due, block.timestamp);
    }

    function cancelPolicy(uint256 _policyId) external nonReentrant {
        Policy storage policy = policies[_policyId];
        require(policy.policyholder == msg.sender || msg.sender == owner(), "not allowed");
        require(policy.status == PolicyStatus.ACTIVE, "not active");
        policy.status = PolicyStatus.CANCELLED;
        emit PolicyCancelled(_policyId, msg.sender);
    }

    // --- Claims hook (called by ClaimManager) ---
    function consumeCoverage(uint256 policyId, uint256 amount) external onlyClaimManager {
        if (amount == 0) return;
        Policy storage p = policies[policyId];
        uint256 remaining = p.coverageAmount > p.claimsUsed ? (p.coverageAmount - p.claimsUsed) : 0;
        require(amount <= remaining, "exceeds remaining");
        p.claimsUsed += amount;
    }

    // --- Views ---
    function getUserPolicies(address _user) external view returns (uint256[] memory) {
        return userPolicies[_user];
    }

    function isPolicyValid(uint256 _policyId) external view returns (bool) {
        if (_policyId == 0 || _policyId > _policyIdCounter) return false;
        Policy memory p = policies[_policyId];
        return p.status == PolicyStatus.ACTIVE && block.timestamp <= p.endDate;
    }

    function getRemainingCoverage(uint256 _pid) external view returns (uint256) {
        Policy memory p = policies[_pid];
        return p.coverageAmount > p.claimsUsed ? (p.coverageAmount - p.claimsUsed) : 0;
    }

    function getTotalPolicies() external view returns (uint256) { return _policyIdCounter; }
}
