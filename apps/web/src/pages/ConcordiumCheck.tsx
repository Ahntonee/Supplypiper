import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { Alert, Button, Card, Wordmark } from "../components/ui";
import { useEnv } from "../session";

interface AccountAgent { tokenId: number; tokenAddress: string; status: string; registeredAt: string | null; ownerIsThisAccount: boolean; badgeValid: boolean | null; badgeIssues: string[] }
interface AccountCheck { network: "testnet"; registry: string; address: string; source: string; checkedAt: string; agents: AccountAgent[]; note: string }
interface BrowserWallet { requestAccounts(): Promise<string[]> }

/** The Concordium Browser Wallet extension injects window.concordium, sometimes after the page has loaded. */
function useWallet() {
  const [wallet, setWallet] = useState<BrowserWallet | null>(() => (window as unknown as { concordium?: BrowserWallet }).concordium ?? null);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const on = () => setWallet((window as unknown as { concordium?: BrowserWallet }).concordium ?? null);
    window.addEventListener("concordium#initialized", on);
    const t = setTimeout(() => { on(); setWaited(true); }, 3000);
    return () => { window.removeEventListener("concordium#initialized", on); clearTimeout(t); };
  }, []);
  return { wallet, waited };
}

export function ConcordiumCheck() {
  const env = useEnv();
  const { wallet, waited } = useWallet();
  const [address, setAddress] = useState<string>("");
  const [typed, setTyped] = useState("");
  const [walletError, setWalletError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const check = useQuery({ queryKey: ["concordium-account", address], enabled: !!address, retry: false, queryFn: () => api<AccountCheck>("GET", `/concordium/account/${encodeURIComponent(address)}`) });

  async function connect() {
    setWalletError(null);
    try {
      const accounts = await wallet!.requestAccounts();
      if (!accounts.length) { setWalletError("The wallet shared no account. Unlock it and choose an account."); return; }
      setAddress(accounts[0]!); setConnected(true);
    } catch (e) { setWalletError("Connection was not approved: " + ((e as Error)?.message ?? "unknown error")); }
  }
  const err = check.error as ApiError | null;
  return (
    <div className="min-h-svh bg-canvas">
      {env.data?.banner && <div role="status" className="bg-attention-bg px-4 py-2 text-center text-sm font-medium text-attention-text">{env.data.banner}</div>}
      <div className="mx-auto grid max-w-2xl gap-6 px-4 py-10">
        <Link to="/" className="justify-self-start"><Wordmark /></Link>
        <Card className="grid gap-5">
          <div>
            <h1 className="text-[28px] font-semibold">Concordium identity check</h1>
            <p className="mt-1 text-sm text-text-muted">Connect a Concordium wallet to see the agents registered by that account in the live <strong>testnet</strong> Agent Registry, and what the registry's own badge check says. Testnet only; test tokens have no real value.</p>
          </div>
          <div className="grid gap-3">
            <Button type="button" onClick={connect} disabled={!wallet}>{connected ? "Connected: choose again" : "Connect Concordium wallet"}</Button>
            {!wallet && waited && <Alert tone="attention" title="No Concordium Browser Wallet found">Open this page in Chrome with the Concordium Browser Wallet extension installed and unlocked, or paste an account address below.</Alert>}
            {walletError && <Alert tone="danger" title="Could not connect">{walletError}</Alert>}
            <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); setConnected(false); setAddress(typed.trim()); }}>
              <label className="text-sm font-medium" htmlFor="addr">Or look up any testnet account address</label>
              <div className="flex gap-2">
                <input id="addr" className="min-h-11 flex-1 rounded-md border border-border bg-surface px-3 text-sm" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="3vCBVQ8A…" autoComplete="off" spellCheck={false} />
                <Button type="submit" variant="secondary" disabled={!typed.trim()}>Look up</Button>
              </div>
            </form>
          </div>
          {address && (
            <section aria-live="polite" className="grid gap-3">
              <p className="text-sm">{connected ? "Wallet account" : "Account"}: <code className="break-all rounded bg-canvas px-1">{address}</code></p>
              {check.isPending && <p className="text-sm text-text-muted">Reading the registry…</p>}
              {err && <Alert tone="danger" title="Could not check">{err.message}</Alert>}
              {check.data && check.data.agents.length === 0 && <Alert tone="info" title="No agents registered">This account owns no agents in the testnet registry (contract {check.data.registry}).</Alert>}
              {check.data?.agents.map((a) => (
                <article key={a.tokenAddress} className="grid gap-2 rounded-lg border border-border p-4">
                  <h2 className="text-base font-semibold">Agent #{a.tokenId}</h2>
                  <dl className="grid gap-1 text-sm">
                    <div><dt className="inline font-medium">Registry status: </dt><dd className="inline">{a.status}{a.ownerIsThisAccount ? ", owned by this account" : ""}</dd></div>
                    <div><dt className="inline font-medium">Registered: </dt><dd className="inline">{a.registeredAt ? new Date(a.registeredAt).toLocaleString() : "unknown"}</dd></div>
                    <div><dt className="inline font-medium">Token: </dt><dd className="inline break-all"><code>{a.tokenAddress}</code></dd></div>
                    <div><dt className="inline font-medium">Verified by Concordium badge: </dt><dd className="inline">{a.badgeValid === true ? "Valid (per the registry's check)" : a.badgeValid === false ? "Not verified yet" : "Not checked (registry badge service unavailable)"}</dd></div>
                  </dl>
                  {a.badgeIssues.length > 0 && <ul className="list-disc pl-5 text-sm text-text-muted">{a.badgeIssues.map((i) => <li key={i}>{i}</li>)}</ul>}
                </article>
              ))}
              {check.data && <p className="text-xs text-text-muted">{check.data.source}, checked {new Date(check.data.checkedAt).toLocaleString()}. {check.data.note}</p>}
            </section>
          )}
          <p className="text-sm text-text-muted">What this page is not: it does not move money (payments are not built), and it does not verify who is holding a wallet. In the product, a supplier agent's quote enters the verified lane only after this kind of registry check passes <em>and</em> a person at the organisation authorises it. <Link className="font-medium text-primary underline" to="/login">Try the sample quote comparison</Link>.</p>
        </Card>
      </div>
    </div>
  );
}
