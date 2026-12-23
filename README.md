# ToknSight

Token, wallet and transaction explorer for Bitcoin Cash CashTokens. Next.js 14 (App Router) + TypeScript + Tailwind. No backend of its own: server components and route handlers call public BCH APIs.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional; defaults work
npm run dev                  # http://localhost:3000
```

Try the example token: http://localhost:3000/token/f71ff98e077adad6d2361bbe13d6d76215e1c9fcd93affeead9ea3c8f1dac21e

Requires Node 18.17+ (Node 20 recommended).

## Routes

| Route | What it shows |
| --- | --- |
| `/token/[tokenId]` | Supply, authchain, AuthHead (active/burned), metadata viewer, **Holders** tab |
| `/address/[address]` | q… and z… addresses, QR, BCH balance, token holdings, cursor-paginated history |
| `/tx/[txid]` | Confirmations, fee, size, inputs/outputs, CashToken/NFT data |
| `/search?q=` | Header search: token ID, address or txid (a 64-hex value is a token if outputs with that category exist, otherwise a tx) |

## Where the data comes from

| Data | Provider | File |
| --- | --- | --- |
| Authchain, genesis, supply, holders, token holdings | Chaingraph GraphQL | `lib/chaingraph.ts` |
| BCH balance, tx history, decoded transactions | Fulcrum over TLS (server side) | `lib/fulcrum.ts` |
| BCMR metadata | On-chain OP_RETURN → IPFS gateways; BCMR indexer fallback | `lib/bcmr.ts` |
| BCH/USD | CoinGecko | `lib/bch.ts` |

**All provider calls are made through `lib/bch.ts`.** To swap a provider, re-implement the function behind the same signature. Endpoint lists live in `.env` and are tried in order; the footer shows the configured hosts.

## Notes and limits

- Holders are computed by reading every unspent fungible output of the category, then grouping by locking script. The list is cached ~2 minutes. Capped at 80,000 UTXOs (a warning is shown if hit).
- Contract detection: P2SH20/P2SH32 → "SMART CONTRACT / LIQUIDITY POOL"; non-standard scripts → "Possibly Contract". Cauldron pools are P2SH32 contracts whose script is per-pool, so there is no fixed address list; multisig wallets are also P2SH, hence the "likely" wording.
- Token USD/BCH value is off by default. Set `TOKEN_PRICE_URL_TEMPLATE` only after checking that endpoint's units.
- Electrum servers often use self-signed certificates, so the TLS client does not verify them. This is read-only public data.
- Circulating supply = sum of unspent outputs; burned = genesis supply minus that.
