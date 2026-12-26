import { expect, test, type Page } from "@playwright/test";

const email = `driver${Date.now()}@example.com`;
const password = "a-long-test-password";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/app");
}

// A green test picture instead of a real camera. There is no face in it.
test.use({
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

test("the demo video wakes the driver up and the drive is saved", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test Driver");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Hello, Test" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Start a drive" }).first().click();
  await page.getByRole("button", { name: "Demo video" }).click();
  await expect(page.getByText("Look at the road")).toBeVisible();
  await expect(page.getByText("Awake", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole("alert")).toContainText("Wake up!", {
    timeout: 15_000,
  });
  await expect(page.getByText("Awake", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  // The video ends after 30 seconds. Until then the drive was saved several times.
  await expect(page.getByRole("heading", { name: /^Drive on/ })).toBeVisible({
    timeout: 40_000,
  });
  await expect(page.getByText("0:29", { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: /Eyes closed\s*\d/ }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete drive" }).click();
  await expect(page.getByText("No drives yet")).toBeVisible();
});

test("a guest without a connection still gets the alarm, and nobody sees the pictures", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000); // the video alone takes 30 seconds
  const uploads: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && uploads.push(r.url()));
  await page.goto("/drive");
  await page.getByRole("button", { name: "Demo video" }).click();
  await expect(page.getByText("Awake", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await context.setOffline(true);
  await expect(page.getByRole("alert")).toContainText("Wake up!", {
    timeout: 15_000,
  });
  // The video has two long closures and five blinks
  await expect(page.getByText("2 alarms, 5 blinks")).toBeVisible({
    timeout: 40_000,
  });
  await expect(page.getByText("Eyes closed", { exact: true })).toHaveCount(2);
  expect(uploads.filter((url) => !url.endsWith("/auth/refresh"))).toEqual([]);
});

test("a drive that ends in a tunnel is sent later", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Start a drive" }).first().click();
  await page.getByRole("button", { name: "Demo video" }).click();
  await expect(page.getByText("Awake", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await context.setOffline(true);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText(/This drive waits on your device/)).toBeVisible({
    timeout: 20_000,
  });
  await context.setOffline(false);
  await page.getByRole("link", { name: "My drives" }).first().click();
  await expect(page.getByRole("cell", { name: "Video" })).toBeVisible({
    timeout: 25_000,
  });
});

test("the server can check the pictures for an old phone, also from the camera", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Start a drive" }).first().click();
  await page
    .getByLabel("Where are the pictures checked?")
    .selectOption("server");
  await page.getByRole("button", { name: "Demo video" }).click();
  await expect(page.getByRole("alert")).toContainText("Wake up!", {
    timeout: 25_000,
  });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("heading", { name: /^Drive on/ })).toBeVisible();

  // The camera of this test shows a green picture without a face
  await page.getByRole("link", { name: "Start a drive" }).first().click();
  await page.getByRole("button", { name: "Use my camera" }).click();
  await expect(page.getByText("No face", { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("heading", { name: /^Drive on/ })).toBeVisible();
});
