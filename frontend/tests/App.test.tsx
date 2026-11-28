import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../src/App";

describe("App", () => {
  it("renders GapFinder AI heading", () => {
    render(<App />);
    expect(screen.getByText("GapFinder AI")).toBeDefined();
  });
});
