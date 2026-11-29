import { fireEvent, render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Notification } from "./message";
import { UserMessageExpansionContext } from "./user-message/expansion-context";
import { createUserMessageExpansion } from "./user-message/expansion";

it("keeps a long Codex warning on one line and restores the details when opened", () => {
  const summary = "Codex is ignoring 1 unrecognized configuration setting. Check for typos.";
  const detail = "`computer_use.windows.always_allowed_app_ids` is ignored.";
  const message = `${summary}\r\n  ${detail}`;
  const expansion = createUserMessageExpansion();
  const makeWarning = () => (
    <div style={{ width: 280 }}>
      <UserMessageExpansionContext.Provider value={expansion}>
        <Notification itemId="warning-1" level="warning" message={message} />
      </UserMessageExpansionContext.Provider>
    </div>
  );
  const row = render(makeWarning());
  const trigger = row.getByRole("button", { name: summary });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(row.getByText(summary).getBoundingClientRect().height).toBe(20);
  expect(row.queryByText(detail, { exact: false })).toBeNull();

  fireEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(row.getByText(detail, { exact: false })).toBeTruthy();
  row.unmount();

  const restored = render(makeWarning());
  const restoredTrigger = restored.getByRole("button", { name: summary });
  expect(restoredTrigger.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(restoredTrigger);
  expect(restored.queryByText(detail, { exact: false })).toBeNull();
});
