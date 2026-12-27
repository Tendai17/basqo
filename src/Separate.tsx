import { useState } from "react";
import { Action, api, Field, Form, Page, useApp, Logo } from "./main";
import { homeFor } from "./shared";
export function Separate() {
  const [code, set] = useState(""),
    [error, fail] = useState(""),
    [sending, send] = useState(false);
  return (
    <Page
      title="Separate your profiles"
      sub="Your existing login has two profiles. Both are protected until you verify a different account for the second profile."
    >
      <Logo />
      <div className="card stack">
        {code ? (
          <>
            <h3>Finish in the other account</h3>
            <p>
              Copy this private code. Sign out and create the other account with
              the email you selected. Verify it, then choose Recover an existing
              profile before filling in your details.
            </p>
            <code style={{ overflowWrap: "anywhere" }}>{code}</code>
            <small>
              This code expires in 30 minutes. You can sign back in here to get
              a new code.
            </small>
          </>
        ) : (
          <>
            <p>
              Choose the profile to keep here. Each profile will retain its own
              listings. You’ll need to sign out to use your other account.
            </p>
            <Form
              label={sending ? "Preparing…" : "Create a private recovery code"}
              submit={async (v) => {
                if (sending) return;
                send(true);
                try {
                  set((await api("separate", v)).pairing);
                } catch (e) {
                  fail((e as Error).message);
                } finally {
                  send(false);
                }
              }}
            >
              <label>
                Keep with this email
                <select name="keep" required defaultValue="">
                  <option value="" disabled>
                    Choose one
                  </option>
                  <option value="client">Client</option>
                  <option value="provider">Provider</option>
                </select>
              </label>
              <Field
                label="Your different email for the other profile"
                name="email"
                type="email"
              />
            </Form>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <Action path="auth/logout">Sign out</Action>
      </div>
    </Page>
  );
}
export function Claim() {
  const { s, act } = useApp();
  return (
    <details className="card">
      <summary>Recover an existing profile</summary>
      <p>
        Only for owners separating two older profiles. This permanently assigns
        each profile and its listings to the corresponding verified login.
      </p>
      <Form
        label="Confirm separate accounts"
        ask="Permanently separate the profiles using these two verified accounts?"
        submit={(v) => act("claim", v, homeFor(s.me!.marketplace_role))}
      >
        <Field label="Private recovery code" name="pairing" />
      </Form>
    </details>
  );
}
