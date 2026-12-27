import { Action, Form, Field, iso, useApp } from "./main";
import { date, money, type Order } from "./shared";
export type Visit = {
  order_id: string;
  ordinal: number;
  starts_at: string;
  ends_at: string;
  status: string;
  proposed?: string;
  proposed_by?: string;
};
export type Step = {
  order_id: string;
  ordinal: number;
  due_at: string;
  status: string;
  feedback?: string;
  submission?: string;
};
export function Progress({ o }: { o: Order }) {
  const { s, act } = useApp(),
    buyer = o.buyer === s.me!.id;
  const visits = s.visits.filter((x) => x.order_id === o.id);
  const steps = s.steps.filter((x) => x.order_id === o.id);
  const active = ["agreed", "active", "revision requested"].includes(o.status);
  return (
    <>
      {!!visits.length && (
        <div className="stack">
          <h3>Service calendar</h3>
          <small>
            Times in CAT · A pause holds your time. Rescheduling requires both
            parties. No automatic charges.
          </small>
          {visits.map((x) => {
            const data = { id: o.id, ordinal: x.ordinal, status: x.status };
            return (
              <details className="qtip" key={x.ordinal}>
                <summary>
                  {date(x.starts_at)} · {x.status}
                </summary>
                <small>Until {date(x.ends_at)}</small>
                {active && ["scheduled", "paused"].includes(x.status) && (
                  <div className="stack">
                    {x.proposed && <p>Proposed · {date(x.proposed)}</p>}
                    {x.proposed && x.proposed_by !== s.me!.id && (
                      <Action
                        path="visit"
                        data={{ ...data, action: "confirm", start: x.proposed }}
                      >
                        Confirm new time
                      </Action>
                    )}
                    <Form
                      label="Suggest new time"
                      submit={(v) =>
                        act("visit", {
                          ...data,
                          action: "move",
                          start: iso(v.start),
                        })
                      }
                    >
                      <Field
                        name="start"
                        label="Reschedule · CAT"
                        type="datetime-local"
                      />
                    </Form>
                    <div className="actions">
                      <Action
                        path="visit"
                        data={{
                          ...data,
                          action: x.status === "paused" ? "resume" : "pause",
                        }}
                      >
                        {x.status === "paused" ? "Resume" : "Pause"}
                      </Action>
                      <Action
                        path="visit"
                        data={{ ...data, action: "cancel" }}
                        ask="Cancel this visit?"
                      >
                        Cancel visit
                      </Action>
                      {!buyer && x.status === "scheduled" && (
                        <Action
                          path="visit"
                          data={{ ...data, action: "complete" }}
                          ask="Confirm this visit took place?"
                        >
                          Visit complete
                        </Action>
                      )}
                    </div>
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
      {!!steps.length && (
        <section className="stack">
          <h3>
            Milestones · {steps.filter((x) => x.status === "approved").length}/
            {steps.length} approved
          </h3>
          <small>Approval records progress separately from payment.</small>
          {steps.map((x) => {
            const data = { id: o.id, ordinal: x.ordinal, status: x.status };
            const m = o.terms.milestones![x.ordinal - 1];
            return (
              <div className="qtip stack" key={x.ordinal}>
                <strong>
                  {m.title} · {x.status}
                </strong>
                <small>
                  {date(x.due_at)} {m.value ? money(m.value) : ""}
                </small>
                <p>
                  {m.description} · {m.deliverables}
                </p>
                {x.submission && <p>Submitted · {x.submission}</p>}
                {x.feedback && <p>Feedback · {x.feedback}</p>}
                {active && buyer && x.status === "submitted" && (
                  <Action
                    path="milestone"
                    data={{ ...data, action: "approve" }}
                  >
                    Approve milestone
                  </Action>
                )}
                {active &&
                  (buyer
                    ? x.status === "submitted"
                    : ["pending", "revision"].includes(x.status)) && (
                    <Form
                      label={
                        buyer
                          ? "Request milestone revision"
                          : "Submit milestone"
                      }
                      submit={(v) =>
                        act("milestone", {
                          ...data,
                          action: buyer ? "revise" : "submit",
                          body: v.body,
                        })
                      }
                    >
                      <Field
                        name="body"
                        type="area"
                        label={buyer ? "Feedback" : "Deliverables or links"}
                      />
                    </Form>
                  )}
              </div>
            );
          })}
        </section>
      )}
    </>
  );
}
