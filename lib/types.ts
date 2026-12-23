export type ScriptKind = "p2pkh" | "p2sh20" | "p2sh32" | "other";

export interface AddrInfo {
  cashAddr: string;
  tokenAddr: string;
  lockingHex: string;
  kind: ScriptKind;
}

export interface TokenData {
  category: string;
  amount: string;
  nft?: { capability: string; commitment: string };
}

export interface Holder {
  lockingHex: string;
  address: string; // cash address, "" when the script has no standard address
  kind: ScriptKind;
  balance: string; // base units
  utxos: number;
}

export interface HoldersResult {
  holders: Holder[]; // sorted by balance desc
  circulating: string; // sum of all unspent fungible outputs
  utxoCount: number;
  truncated: boolean;
}

export interface TokenMeta {
  name?: string;
  symbol?: string;
  decimals: number;
  description?: string;
  iconUrl?: string;
  source: "bcmr-onchain" | "bcmr-indexer" | "none";
  raw?: unknown;
  warning?: string;
}

export interface TokenOverview {
  tokenId: string;
  genesisTxid: string;
  genesisHeight: number | null;
  genesisTime: number | null;
  totalSupply: string;
  authchainLength: number;
  authchainTruncated: boolean;
  authchainLimit: number;
  metadataUpdates: number;
  authHead: { txid: string; burned: boolean };
  lastUpdate: { time: number | null; type: string };
  metadataUri?: string;
  meta: TokenMeta;
  notices: string[];
}

export interface TxInput {
  txid: string;
  vout: number;
  coinbase: boolean;
  address?: string;
  lockingHex?: string;
  valueSats?: number;
  token?: TokenData;
}

export interface TxOutput {
  n: number;
  valueSats: number;
  lockingHex: string;
  address?: string;
  opReturn: boolean;
  token?: TokenData;
}

export interface TxView {
  txid: string;
  confirmations: number;
  blockHeight: number | null;
  time: number | null;
  size: number | null;
  feeSats: number | null;
  inputs: TxInput[];
  outputs: TxOutput[];
  inputsTruncated: boolean;
}

export type AddrTxType = "received" | "sent" | "self" | "token mint" | "token send" | "token receive";

export interface AddrTx {
  txid: string;
  time: number | null;
  height: number | null;
  confirmations: number;
  type: AddrTxType;
  bchDeltaSats: number;
  tokenDeltas: { category: string; amount: string }[];
}

export interface AddressSummary {
  addr: AddrInfo;
  balanceSats: number;
  unconfirmedSats: number;
  tokens: { category: string; fungible: string; nfts: number; utxos: number }[];
  txCount: number;
  warnings: string[];
}
