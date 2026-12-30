import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../src/services/api.js", () => ({ api: { aiCommand: vi.fn() } }));
import { api } from "../src/services/api.js";
import EditorView from "../src/EditorView.jsx";
import ErrorBoundary from "../src/editor/ErrorBoundary.jsx";

const START = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Untitled document" }] },
    { type: "paragraph", content: [{ type: "text", text: "Start typing." }] },
  ],
};
const doc = () => document.querySelector(".doc-body");

async function sendChat(user, text) {
  const input = screen.getByLabelText("Message DocPilot AI");
  await user.clear(input);
  await user.type(input, text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

async function mount(content = START, onChange = vi.fn()) {
  const user = userEvent.setup();
  render(<EditorView title="Test Doc" content={content} onChange={onChange} />);
  await waitFor(() => expect(doc()).toBeTruthy());
  return { user, onChange };
}

beforeEach(() => {
  cleanup();
  api.aiCommand.mockReset();
  api.aiCommand.mockResolvedValue({ configured: false });
});

describe("EditorView", () => {
  it("renders the document and chatbot panel", async () => {
    await mount();
    expect(doc().querySelector("h1").textContent).toBe("Untitled document");
    expect(screen.getByLabelText("Message DocPilot AI")).toBeTruthy();
  });

  it('"add triangle" inserts a triangle via chatbot', async () => {
    const { user } = await mount();
    await sendChat(user, "add triangle");
    await waitFor(() => expect(doc().querySelector("polygon")).toBeTruthy());
  });

  it("changes font family via chatbot", async () => {
    const { user } = await mount();
    await sendChat(user, "change font to Times New Roman for all text");
    await waitFor(() => expect(doc().innerHTML).toContain("Times New Roman"));
  });

  it("researches a topic and inserts structured content into the document", async () => {
    const { user } = await mount();
    await sendChat(user, "Research distributed systems");
    await waitFor(() => expect(doc().textContent).toContain("Research Overview: Distributed systems"));
  });

  it('"make the heading blue" colours the heading', async () => {
    const { user } = await mount();
    await sendChat(user, "make the heading blue");
    await waitFor(() =>
      expect(doc().querySelector("h1 span")?.getAttribute("style") ?? "").toMatch(/#2563eb|rgb\(37, 99, 235\)/i)
    );
  });

  it("inserts a table of the requested size", async () => {
    const { user } = await mount();
    await sendChat(user, "insert a table with 2 rows and 4 columns");
    await waitFor(() => expect(doc().querySelector("table")).toBeTruthy());
    expect(doc().querySelectorAll("tr").length).toBe(2);
    expect(doc().querySelectorAll("tr")[0].children.length).toBe(4);
  });

  it("toolbar buttons work, and undo reverses a change", async () => {
    const { user } = await mount();
    await user.click(screen.getByRole("button", { name: "Heading 2" }));
    await waitFor(() => expect(doc().querySelector("h2")).toBeTruthy());
    await sendChat(user, "add circle");
    await waitFor(() => expect(doc().querySelector("circle")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(doc().querySelector("circle")).toBeNull());
  });
});

describe("ErrorBoundary", () => {
  it("shows a recovery screen instead of a blank page", () => {
    const Boom = () => {
      throw new Error("boom");
    };
    const keep = console.error;
    console.error = () => {};
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );
    console.error = keep;
    expect(within(screen.getByRole("alert")).getByText("Something broke")).toBeTruthy();
  });
});
