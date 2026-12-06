/**
 * MemphisGate — sign-in and username, in the game's own visual language.
 *
 * This replaces the generic `.panel` strip that `thebes-deploy add auth`
 * scaffolds. Same contract (takes a `MemphisAuth`, renders the whole
 * signed-out / pending-create / signed-in flow), same filename so the
 * scaffold's manual-mount step still reads true — but it belongs to a menu
 * made of scratched planks rather than to a settings page.
 *
 * THE STATES, and the confirm is the point:
 *   - signed out: a name field (or, for a device without the passkey, the
 *     name and the 12-word recovery phrase).
 *   - name has no identity yet: CONFIRM before registering. Memphis throws
 *     `NameNotRegistered` rather than silently minting an identity for a
 *     typo, and `useMemphis` turns that into `pendingCreate` instead of an
 *     error. Skipping this step is how a player ends up with two passkeys
 *     and a split scoreboard history.
 *   - then the recovery phrase, shown BEFORE anything is created: Memphis
 *     refuses a one-factor identity, so a new one is this device's passkey
 *     and these words, registered together once they are written down.
 *   - signed in: who you are, the username you show on the board, and out.
 *
 * Passkeys need the gateway origin. On `npm run dev` sign-in cannot work at
 * all — the browser refuses the credential because passkey.js pins the
 * relying-party id. That is stated in the UI rather than left to fail
 * mysteriously, because it will otherwise be reported as a bug every time.
 */
import { useEffect, useState } from 'react';
import type { MemphisAuth } from './useMemphis';
import { getUsername, setUsername } from './lib/scores';

const isLocalhost =
  typeof location !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

export default function MemphisGate({ auth }: { auth: MemphisAuth }) {
  const [name, setName] = useState('');
  const [username, setUsernameField] = useState('');
  const [savedUsername, setSavedUsername] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const [wroteItDown, setWroteItDown] = useState(false);
  const [usePhrase, setUsePhrase] = useState(false);
  const [phraseInput, setPhraseInput] = useState('');

  // A fresh phrase must be acknowledged afresh.
  useEffect(() => setWroteItDown(false), [auth.createPhrase]);

  // Load whatever display name this identity already claimed.
  useEffect(() => {
    let live = true;
    const who = auth.session?.name;
    if (!who) { setSavedUsername(null); return; }
    getUsername(who)
      .then((u) => { if (live) { setSavedUsername(u); setUsernameField(u); } })
      .catch(() => { /* board is optional; sign-in still worked */ });
    return () => { live = false; };
  }, [auth.session?.name]);

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    const who = auth.session?.name;
    const u = username.trim();
    if (!who || !u || saving) return;
    setSaving(true);
    setNameError(undefined);
    try {
      const got = await setUsername(who, u);
      setSavedUsername(got);
      setUsernameField(got);
    } catch (err) {
      // The canister traps with a readable reason ("that username is already
      // taken", "username must be 3-24 characters"). Show it as-is.
      setNameError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (auth.signedIn) {
    return (
      <div className="auth">
        <p className="auth-who">
          <span className="auth-label">signed in</span>
          <strong>{savedUsername || auth.displayName}</strong>
        </p>
        <form className="auth-row" onSubmit={claim}>
          <input
            className="auth-input"
            value={username}
            onChange={(e) => setUsernameField(e.target.value)}
            placeholder="name on the board"
            aria-label="Public username"
            maxLength={24}
          />
          <button
            className="btn btn--ghost"
            type="submit"
            disabled={saving || !username.trim() || username.trim() === savedUsername}
          >
            {saving ? '…' : savedUsername ? 'Rename' : 'Claim'}
          </button>
        </form>
        {nameError && <p className="auth-error">{nameError}</p>}
        <button className="auth-out" onClick={() => void auth.signOut()} disabled={auth.busy}>
          {auth.busy ? 'signing out…' : 'sign out'}
        </button>
      </div>
    );
  }

  if (auth.pendingCreate && auth.createPhrase) {
    return (
      <div className="auth">
        <p className="auth-who">
          <span className="auth-label">first</span>
          your recovery phrase for <strong>{auth.pendingCreate}</strong>
        </p>
        <p className="auth-hint auth-hint--key">
          Write these 12 words down and keep them somewhere safe. They are one of
          the keys to this identity, and the only one that does not live on a
          device. Memphis cannot show them to you again.
        </p>
        <ol className="auth-phrase">
          {auth.createPhrase.split(/\s+/).map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ol>
        <label className="auth-check">
          <input
            type="checkbox"
            checked={wroteItDown}
            onChange={(e) => setWroteItDown(e.target.checked)}
            disabled={auth.busy}
          />
          I have written the phrase down
        </label>
        <div className="auth-row">
          <button
            className="btn btn--ghost"
            onClick={() => void auth.finishCreate()}
            disabled={auth.busy || !wroteItDown}
          >
            {auth.busy ? 'waiting for passkey…' : 'Continue'}
          </button>
          <button className="auth-out" onClick={auth.cancelCreate} disabled={auth.busy}>
            cancel
          </button>
        </div>
        {auth.busy && auth.progress && <p className="auth-hint">{auth.progress}</p>}
        {auth.error && <p className="auth-error">{auth.error}</p>}
      </div>
    );
  }

  if (auth.pendingCreate) {
    return (
      <div className="auth">
        <p className="auth-who">
          Nothing answers to <strong>{auth.pendingCreate}</strong>.
        </p>
        <div className="auth-row">
          <button className="btn btn--ghost" onClick={() => void auth.confirmCreate()} disabled={auth.busy}>
            Claim it
          </button>
          <button className="auth-out" onClick={auth.cancelCreate} disabled={auth.busy}>
            another name
          </button>
        </div>
        {auth.error && <p className="auth-error">{auth.error}</p>}
        <p className="auth-hint">
          Claiming makes two keys: a passkey on this device, and 12 words you
          write down — shown next, before anything is created.
        </p>
      </div>
    );
  }

  if (usePhrase) {
    const n = name.trim();
    const words = phraseInput.trim().split(/\s+/).filter(Boolean).length;
    return (
      <div className="auth">
        <form
          className="auth-stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!n || words !== 12) return;
            void auth
              .signInWithPhrase(n.endsWith('.thebes') ? n : `${n}.thebes`, phraseInput)
              .then(() => {
                setPhraseInput('');
                setUsePhrase(false);
              })
              .catch(() => {});
          }}
        >
          <input
            className="auth-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="yourname.thebes"
            aria-label="Memphis name"
            autoComplete="username"
          />
          <textarea
            className="auth-input"
            value={phraseInput}
            onChange={(e) => setPhraseInput(e.target.value)}
            placeholder="the 12 words, in order"
            aria-label="Recovery phrase"
            rows={3}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <div className="auth-row">
            <button className="btn btn--ghost" type="submit" disabled={auth.busy || !n || words !== 12}>
              {auth.busy ? '…' : 'Sign in'}
            </button>
            <button
              type="button"
              className="auth-out"
              onClick={() => {
                setPhraseInput('');
                setUsePhrase(false);
              }}
              disabled={auth.busy}
            >
              back to passkey
            </button>
          </div>
        </form>
        {auth.busy && auth.progress && <p className="auth-hint">{auth.progress}</p>}
        {auth.error && <p className="auth-error">{auth.error}</p>}
        <p className="auth-hint">
          For a device without your passkey. Anyone holding these words can sign
          in as you — type them only on a device you trust.
        </p>
      </div>
    );
  }

  return (
    <div className="auth">
      <form
        className="auth-row"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim();
          if (!n) return;
          // The client requires the `.thebes` suffix; append it rather than
          // making the player learn that from a thrown error.
          void auth.signIn(n.endsWith('.thebes') ? n : `${n}.thebes`).catch(() => {});
        }}
      >
        <input
          className="auth-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="yourname.thebes"
          aria-label="Memphis name"
          autoComplete="username webauthn"
        />
        <button className="btn btn--ghost" type="submit" disabled={auth.busy || !name.trim()}>
          {auth.busy ? '…' : 'Sign in'}
        </button>
      </form>
      {auth.error && <p className="auth-error">{auth.error}</p>}
      <button className="auth-out" onClick={() => setUsePhrase(true)} disabled={auth.busy}>
        lost your device? use your recovery phrase
      </button>
      <p className="auth-hint">
        {isLocalhost
          ? 'Passkeys need the gateway origin — sign-in does not work on localhost. Deploy, then sign in there.'
          : 'Sign in to be counted. A new name asks before it claims you.'}
      </p>
    </div>
  );
}
