// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title CoreProtocol
 * @notice Thin registry so the dapp has a single well-known address to discover components.
 */
contract CoreProtocol is Ownable {
    address public policyManager;
    address public claimManager;
    address public riskPool;

    event SetAddresses(address policyManager, address claimManager, address riskPool);

    // Use OZ v4/v5 compatible pattern // Todo: write an article on this 
    constructor(address _owner) {
        _transferOwnership(_owner);
    }

    function setAddresses(address _pm, address _cm, address _pool) external onlyOwner {
        policyManager = _pm;
        claimManager  = _cm;
        riskPool      = _pool;
        emit SetAddresses(_pm, _cm, _pool);
    }
}
