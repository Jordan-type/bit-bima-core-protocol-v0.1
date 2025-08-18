// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/security/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title RiskPoolTreasury
 * @notice Holds ERC-20 stablecoins (e.g., cUSD/cEUR) for BitBima premiums & payouts.
 * @dev Only PolicyManager/PremiumRouter can record deposits. Only ClaimManager can payout.
 */
contract RiskPoolTreasury is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public policyManager;      // sells/renews policies
    address public claimManager;       // approves & triggers payouts
    address public premiumRouter;      // optional splitter

    mapping(address => bool) public acceptedToken;
    mapping(address => uint256) public totalPremiums;
    mapping(address => uint256) public totalPayouts;

    event ManagersUpdated(address policyManager, address claimManager, address premiumRouter);
    event TokenWhitelisted(address token, bool enabled);

    // <= 3 indexed topics each (limit)
    event PremiumDeposited(
        address indexed token,
        address indexed payer,
        uint256 amount,
        uint256 indexed policyId,
        address caller
    );

    event PayoutExecuted(
        address indexed token,
        address indexed to,
        uint256 amount,
        uint256 indexed claimId,
        address caller
    );

    // OZ v4/v5 compatible owner init
    constructor(address _owner) {
        _transferOwnership(_owner);
    }

    // --- Admin ---
    function setManagers(address _policyManager, address _claimManager, address _premiumRouter) external onlyOwner {
        policyManager = _policyManager;
        claimManager  = _claimManager;
        premiumRouter = _premiumRouter;
        emit ManagersUpdated(_policyManager, _claimManager, _premiumRouter);
    }

    function setAcceptedToken(address token, bool enabled) external onlyOwner {
        acceptedToken[token] = enabled;
        emit TokenWhitelisted(token, enabled);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // --- Modifiers ---
    modifier onlyPolicyOrRouter() {
        require(msg.sender == policyManager || msg.sender == premiumRouter, "Not policy/router");
        _;
    }
    modifier onlyClaimManager() {
        require(msg.sender == claimManager, "Not claim manager");
        _;
    }
    modifier tokenAllowed(address token) {
        require(acceptedToken[token], "Token not accepted");
        _;
    }

    // --- Premium intake paths ---
    function depositPremiumFrom(address token, address from, uint256 amount, uint256 policyId)
        external
        whenNotPaused
        nonReentrant
        onlyPolicyOrRouter
        tokenAllowed(token)
    {
        require(amount > 0, "Amount=0");
        IERC20(token).safeTransferFrom(from, address(this), amount);
        totalPremiums[token] += amount;
        emit PremiumDeposited(token, from, amount, policyId, msg.sender);
    }

    function notifyPremium(address token, address payer, uint256 amount, uint256 policyId)
        external
        whenNotPaused
        onlyPolicyOrRouter
        tokenAllowed(token)
    {
        require(amount > 0, "Amount=0");
        totalPremiums[token] += amount;
        emit PremiumDeposited(token, payer, amount, policyId, msg.sender);
    }

    // --- Payouts ---
    function payout(address token, address to, uint256 amount, uint256 claimId)
        external
        whenNotPaused
        nonReentrant
        onlyClaimManager
        tokenAllowed(token)
    {
        require(to != address(0), "zero addr");
        require(amount > 0, "Amount=0");
        totalPayouts[token] += amount;
        IERC20(token).safeTransfer(to, amount);
        emit PayoutExecuted(token, to, amount, claimId, msg.sender);
    }

    // --- Admin finance ---
    function withdraw(address token, uint256 amount, address to) external onlyOwner nonReentrant {
        IERC20(token).safeTransfer(to, amount);
        emit Withdrawn(token, amount, to);
    }

    event Withdrawn(address indexed token, uint256 amount, address to);

    function balanceOf(address token) external view returns (uint256) {
        return IERC20(token).balanceOf(address(this));
    }
}
