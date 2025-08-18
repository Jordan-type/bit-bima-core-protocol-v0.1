// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IPolicyManager {
    function isPolicyValid(uint256 policyId) external view returns (bool);

    // Matches the public mapping getter for policies(...)
    function policies(uint256 policyId) external view returns (
        uint256 policyId_,
        address policyholder,
        uint8 planType,
        uint8 paymentType,
        address paymentToken,
        uint256 coverageAmount,
        uint256 deductible,
        uint256 premium,
        uint256 startDate,
        uint256 endDate,
        uint256 lastPaymentDate,
        uint8 status,
        string memory ipfsMetadata,
        uint256 totalPaid,
        uint256 claimsUsed
    );

    // Called by ClaimManager to burn remaining coverage
    function consumeCoverage(uint256 policyId, uint256 amount) external;
}
