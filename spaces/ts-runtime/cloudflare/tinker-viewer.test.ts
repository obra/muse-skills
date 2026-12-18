import { expect, test } from "bun:test";
import { tinkerViewerRequest } from "./src/tinker-viewer";

const SHADOW = "https://musewa-example.h.metaaiusercontent.com/actions";

test("a request without Tinker's signed-in viewer headers is a guest of the public share", async () => {
  const request = tinkerViewerRequest(new Request(SHADOW, {
    method: "POST",
    headers: {
      "x-cloudflare-spaces-is-owner": "true",
      "x-cloudflare-spaces-space-slug": "demo-app",
      "x-cloudflare-spaces-public-access": "another-share",
      "content-type": "application/json",
    },
    body: JSON.stringify({ title: "kept" }),
  }), "demo-app-exi5xezg7yb1xs");

  expect(request.headers.has("x-cloudflare-spaces-is-owner")).toBe(false);
  expect(request.headers.has("x-cloudflare-spaces-space-slug")).toBe(false);
  expect(request.headers.get("x-cloudflare-spaces-public-access")).toBe("demo-app-exi5xezg7yb1xs");
  expect(request.headers.get("content-type")).toBe("application/json");
  expect(await request.json()).toEqual({ title: "kept" });
});

test("Tinker's signed-in viewer headers reach the app unchanged", () => {
  const signedIn = new Request(SHADOW, {
    method: "POST",
    headers: {
      "x-cloudflare-spaces-viewer-authenticated": "1",
      "x-cloudflare-spaces-is-owner": "true",
      "x-cloudflare-spaces-space-slug": "demo-app",
      "x-cloudflare-spaces-space-id": "exi5xezg7yb1xs",
    },
  });

  const request = tinkerViewerRequest(signedIn, "demo-app-exi5xezg7yb1xs");

  expect(request).toBe(signedIn);
  expect(request.headers.has("x-cloudflare-spaces-public-access")).toBe(false);
});
