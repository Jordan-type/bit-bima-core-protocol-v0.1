require("@nomicfoundation/hardhat-ignition/modules");
require("@nomicfoundation/hardhat-toolbox");
// require('hardhat-gas-reporter';
// import 'solidity-coverage';
require("dotenv").config({ path: ".env" });

const WALLET_PK = process.env.PRIVATE_KEY ?? '';
const HOLESKY_RPC_URL = process.env.HOLESKY_RPC_URL ?? 'https://ethereum-holesky-rpc.publicnode.com';

const withAccounts = (WALLET_PK) => (WALLET_PK && WALLET_PK.length > 0 ? [WALLET_PK] : []);

/** @type import('hardhat/config').HardhatUserConfig */
const config = {
  solidity: {
    version: '0.8.20',
    settings: { optimizer: { enabled: true, runs: 800 }, viaIR: true },
  },
  networks: {
    hardhat: { 
      allowUnlimitedContractSize: false,
      chainId: 31337 
    },
    localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
    sepolia: {
      url: `https://eth-sepolia.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY_SEPOLIA}`,
      accounts: withAccounts(WALLET_PK),
    },
    ethereum: {
      url: `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY_MAIN}`,
      accounts: withAccounts(WALLET_PK),
      chainId: 44787,
    },
    lisk: {
      url: 'https://rpc.api.lisk.com',
      accounts: withAccounts(WALLET_PK),
      gasPrice: 1000000000,
    },
    
    liskSepolia: {
      url: 'https://rpc.sepolia-api.lisk.com',
      accounts: withAccounts(WALLET_PK),
    },

    base_sepolia: {
      url: `https://sepolia.base.org`,
      accounts: withAccounts(WALLET_PK),
    },

    base_main: {
      url: `https://sepolia.base.org`,
      accounts: withAccounts(WALLET_PK) ,
    },

    alfajores: {
      url: "https://alfajores-forno.celo-testnet.org",
      accounts: withAccounts(WALLET_PK),
    },
    
    celo: {
      url: "https://forno.celo.org",
      accounts: withAccounts(WALLET_PK),
    },
    holesky: {
      url: HOLESKY_RPC_URL,
      accounts: withAccounts(WALLET_PK),
      chainId: 17000,
      gasPrice: 20_000_000_000,
      gas: 8_000_000,
      timeout: 60_000,
      confirmations: 2,
    },
  },
  etherscan: {
    apiKey: {
      "celo": process.env.ETHERSCAN_API_KEY,
    },
    customChains: [
      {
        network: 'holesky',
        chainId: 17000,
        urls: {
          apiURL: 'https://api.holesky.etherscan.io/api',
          browserURL: 'https://holesky.etherscan.io',
        },
      },
      {
        network: "celo",
        chainId: 42220,
        urls: {
          apiURL: "https://api.celoscan.io/api",
          browserURL: "https://celoscan.io",
        },
      }
    ],
  },
  sourcify: {
    enabled: false,
  },
  paths: {
    sources: './contracts',
    tests: './test',
    cache: './cache',
    artifacts: './artifacts',
    deployments: './deployments',
  },
};

module.exports = config;
