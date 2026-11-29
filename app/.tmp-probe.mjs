const sig = "wPA7eaQX3sMjqGNEA7LxouxEjfZjam9fSQhjdc69wecaLLPBexgN2aTYosXceLnfcyWeHLeWpyDdtzrUEiEM5Eq";
const body = { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }] };
fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  .then((r) => r.json())
  .then((j) => {
    if (j.error) { console.log("RPC ERROR", JSON.stringify(j.error)); return; }
    const tx = j.result;
    if (!tx) { console.log("null result - not found"); return; }
    console.log("slot", tx.slot, "version", tx.version, "err", JSON.stringify(tx.meta && tx.meta.err));
    console.log("keys", tx.transaction.message.accountKeys.length, "static", (tx.transaction.message.staticAccountKeys||[]).length);
    const ix = tx.transaction.message.instructions || tx.transaction.message.compiledInstructions;
    console.log("instructions", ix.length, "data type", typeof ix[ix.length-1].data, "ctor", ix[ix.length-1].data && ix[ix.length-1].data.constructor && ix[ix.length-1].data.constructor.name);
    console.log("logs", (tx.meta.logMessages||[]).length);
    console.log("tokenBalances pre/post", (tx.meta.preTokenBalances||[]).length, (tx.meta.postTokenBalances||[]).length);
  })
  .catch((e) => console.log("FETCH FAILED", e.message));
