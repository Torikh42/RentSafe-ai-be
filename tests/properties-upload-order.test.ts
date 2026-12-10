import { beforeEach, describe, expect, it, mock } from "bun:test";

let uploads = 0;
let updates = 0;
let ownerId: string | null = "landlord-1";

mock.module("../src/services/cloudinary.service", () => ({
  CloudinaryService: class {
    async upload() {
      uploads += 1;
      return "https://res.cloudinary.test/properties/x.jpg";
    }
  },
}));

const property = {
  id: "prop-1",
  landlordId: "landlord-1",
  name: "Kos Mawar",
  address: "Jl. Mawar 1",
  price: 1_000_000,
  description: null,
  image: null,
  images: [],
  facilities: [],
  type: "kos",
  rooms: 1,
  available: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const fakeDb = {
  select: () => ({
    from: () => ({
      where: () => ({
        limit: async () => (ownerId ? [{ landlordId: ownerId }] : []),
      }),
    }),
  }),
  update: () => ({
    set: () => ({
      where: () => ({
        returning: async () => {
          updates += 1;
          return [property];
        },
      }),
    }),
  }),
};

let activeUser = {
  id: "landlord-1",
  name: "L",
  email: "l@test.com",
  role: "landlord",
};

mock.module("../src/db", () => ({ getDb: () => fakeDb }));
mock.module("../src/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => ({
        user: activeUser,
        session: {
          id: "s1",
          userId: activeUser.id,
          expiresAt: new Date(),
        },
      }),
      generateOpenAPISchema: async () => ({ paths: {}, components: {} }),
    },
  }),
}));

const { app } = await import("../src/app");

const mockEnv = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "sec",
  BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:8787",
  FRONTEND_URLS: "http://localhost:3000",
  NODE_ENV: "development",
  CLOUDINARY_CLOUD_NAME: "c",
  CLOUDINARY_API_KEY: "k",
  CLOUDINARY_API_SECRET: "s",
  GOOGLE_GENERATIVE_AI_API_KEY: "g",
  MIDTRANS_SERVER_KEY: "m",
  MIDTRANS_IS_PRODUCTION: "false",
};

function patchWithImage() {
  const form = new FormData();
  form.set("name", "Kos Baru");
  form.set(
    "image",
    new File([new Uint8Array([1, 2, 3])], "a.jpg", { type: "image/jpeg" }),
  );
  return app.fetch(
    new Request("http://localhost/api/properties/prop-1", {
      method: "PATCH",
      body: form,
    }),
    mockEnv,
  );
}

describe("PATCH /api/properties/:id upload ordering", () => {
  beforeEach(() => {
    uploads = 0;
    updates = 0;
    ownerId = "landlord-1";
    activeUser = {
      id: "landlord-1",
      name: "L",
      email: "l@test.com",
      role: "landlord",
    };
  });

  it("does not upload media when the caller does not own the property", async () => {
    ownerId = "someone-else";
    const res = await patchWithImage();
    expect(res.status).toBe(404);
    expect(uploads).toBe(0);
    expect(updates).toBe(0);
  });

  it("does not upload media when the property does not exist", async () => {
    ownerId = null;
    const res = await patchWithImage();
    expect(res.status).toBe(404);
    expect(uploads).toBe(0);
  });

  it("uploads and updates when the caller owns the property", async () => {
    const res = await patchWithImage();
    expect(res.status).toBe(200);
    expect(uploads).toBe(1);
    expect(updates).toBe(1);
  });
});
