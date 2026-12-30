import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../src/services/api.js", () => ({
  getCollabWsUrl: () => "ws://localhost:4000/ws/collab",
  api: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    listDocs: vi.fn(),
    createDoc: vi.fn(),
    getDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    aiCommand: vi.fn(),
    joinByCode: vi.fn(),
    addCollaborator: vi.fn(),
    updateCollaboratorRole: vi.fn(),
    removeCollaborator: vi.fn(),
    updateShareLink: vi.fn(),
  },
}));
import { api } from "../src/services/api.js";
import App from "../src/App.jsx";
import AuthScreen from "../src/AuthScreen.jsx";
import Workspace from "../src/Workspace.jsx";

const err = (status, message) => Object.assign(new Error(message), { status });
const USER = { id: "u1", name: "Ada", email: "ada@example.com" };
const CONTENT = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "My notes" }] }] };
const DOC = { id: "d1", title: "My notes", role: "admin", collaborators: [], content: CONTENT, updatedAt: "2026-01-01T00:00:00Z" };

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.confirm = vi.fn(() => true);
  api.aiCommand.mockResolvedValue({ configured: false });
});

describe("AuthScreen", () => {
  it("signs in and passes the user up", async () => {
    api.login.mockResolvedValue({ user: USER });
    const onAuth = vi.fn();
    const user = userEvent.setup();
    render(<AuthScreen onAuth={onAuth} />);
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "Passw0rdOK");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(onAuth).toHaveBeenCalledWith(USER));
    expect(api.login).toHaveBeenCalledWith("ada@example.com", "Passw0rdOK");
  });
});

describe("App", () => {
  it("shows the sign-in screen when there is no session", async () => {
    api.me.mockRejectedValue(err(401, "Please sign in."));
    render(<App />);
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("goes straight to the documents when a session exists", async () => {
    api.me.mockResolvedValue({ user: USER });
    api.listDocs.mockResolvedValue({ documents: [DOC] });
    api.getDoc.mockResolvedValue({ document: DOC });
    render(<App />);
    await waitFor(() => expect(document.querySelector(".doc-body h1")?.textContent).toBe("My notes"));
  });
});

describe("Workspace", () => {
  it("creates a first document when the account has none", async () => {
    api.listDocs.mockResolvedValue({ documents: [] });
    api.createDoc.mockResolvedValue({ document: DOC });
    render(<Workspace user={USER} onSignOut={vi.fn()} />);
    await waitFor(() => expect(document.querySelector(".doc-body")).toBeTruthy());
    expect(api.createDoc).toHaveBeenCalledTimes(1);
  });

  it("opens the Share & Access modal for admin users", async () => {
    api.listDocs.mockResolvedValue({ documents: [DOC] });
    api.getDoc.mockResolvedValue({ document: DOC });
    const user = userEvent.setup();
    render(<Workspace user={USER} onSignOut={vi.fn()} />);
    await waitFor(() => expect(document.querySelector(".doc-body")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Share & Access" }));
    expect(await screen.findByText("Share & Access Control")).toBeTruthy();
  });
});
