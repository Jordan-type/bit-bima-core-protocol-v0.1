// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IRiskPool {
    function notifyPremium(address token, address payer, uint256 amount, uint256 policyId) external;
    function depositPremiumFrom(address token, address from, uint256 amount, uint256 policyId) external;
    function payout(address token, address to, uint256 amount, uint256 claimId) external;
}
