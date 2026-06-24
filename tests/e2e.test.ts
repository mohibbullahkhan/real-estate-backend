import request from "supertest";
import app from "../src/app";
import prisma from "../src/config/db";
import bcrypt from "bcryptjs";

describe("End-to-End Test Suite", () => {
  let adminToken = "";
  let adminId = "";
  const adminEmail = "testadmin@example.com";
  const adminPassword = "TestPassword123";
  let createdPropertyId = "";
  let createdLeadId = "";

  beforeAll(async () => {
    // Clean DB
    await prisma.lead.deleteMany({});
    await prisma.property.deleteMany({});
    await prisma.admin.deleteMany({});

    // Seed Admin
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    const admin = await prisma.admin.create({
      data: {
        email: adminEmail,
        password: hashedPassword,
      },
    });
    adminId = admin.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe("Phase 2 - Authentication Flow", () => {
    it("POST /api/auth/login - Success", async () => {
      const res = await request(app).post("/api/auth/login").send({
        email: adminEmail,
        password: adminPassword,
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.admin.email).toBe(adminEmail);
      expect(res.body.data.admin.password).toBeUndefined(); // no password in response
      adminToken = res.body.data.token;
    });

    it("POST /api/auth/login - Wrong password", async () => {
      const res = await request(app).post("/api/auth/login").send({
        email: adminEmail,
        password: "WrongPassword",
      });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe("Invalid credentials");
    });

    it("POST /api/auth/login - Non-existent email", async () => {
      const res = await request(app).post("/api/auth/login").send({
        email: "nobody@example.com",
        password: "Password",
      });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe("Invalid credentials");
    });

    it("GET /api/auth/me - Success", async () => {
      const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe(adminEmail);
    });

    it("GET /api/auth/me - No token", async () => {
      const res = await request(app).get("/api/auth/me");
      expect(res.status).toBe(401);
      expect(res.body.message).toBe("No token provided");
    });

    it("POST /api/auth/forgot-password - Valid email", async () => {
      const res = await request(app).post("/api/auth/forgot-password").send({ email: adminEmail });
      expect(res.status).toBe(200);
      expect(res.body.message).toBe("If this email exists, a reset link has been sent");

      // Verify DB has token
      const admin = await prisma.admin.findUnique({ where: { email: adminEmail } });
      expect(admin?.resetToken).not.toBeNull();
      expect(admin?.resetTokenExpiry).not.toBeNull();
    });

    // We can't fully end-to-end test reset-password without intercepting the random token, 
    // so we'll test the failing parts.
    it("POST /api/auth/reset-password - Invalid token", async () => {
      const res = await request(app).post("/api/auth/reset-password").send({
        email: adminEmail,
        token: "invalidtoken",
        newPassword: "NewPassword123"
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Invalid or expired reset token");
    });
  });

  describe("Phase 4 - Property CRUD", () => {
    const validProperty = {
      title: "Beautiful Villa",
      description: "A nice place",
      price: 500000,
      address: "123 Test St",
      city: "Test City",
      bedrooms: 4,
      bathrooms: 3,
      sqft: 2500,
      propertyType: "House",
      listingType: "Sale"
    };

    it("POST /api/properties - Success (Protected)", async () => {
      const res = await request(app)
        .post("/api/properties")
        .set("Authorization", `Bearer ${adminToken}`)
        .send(validProperty);
      
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe(validProperty.title);
      createdPropertyId = res.body.data.id;
    });

    it("POST /api/properties - Missing auth", async () => {
      const res = await request(app).post("/api/properties").send(validProperty);
      expect(res.status).toBe(401);
    });

    it("POST /api/properties - Missing fields", async () => {
      const res = await request(app)
        .post("/api/properties")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ title: "Only Title" });
      expect(res.status).toBe(400); // Validation error
    });

    it("GET /api/properties - Public list", async () => {
      const res = await request(app).get("/api/properties");
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it("GET /api/properties/:id - Public single", async () => {
      const res = await request(app).get(`/api/properties/${createdPropertyId}`);
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(createdPropertyId);
    });

    it("PUT /api/properties/:id - Protected update", async () => {
      const res = await request(app)
        .put(`/api/properties/${createdPropertyId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ price: 450000 });
      expect(res.status).toBe(200);
      expect(res.body.data.price).toBe(450000);
      expect(res.body.data.title).toBe(validProperty.title); // Unchanged
    });
  });

  describe("Phase 5 - Lead Management", () => {
    const validLead = {
      name: "John Doe",
      email: "john@example.com",
      message: "I am interested."
    };

    it("POST /api/leads - Public submission", async () => {
      const res = await request(app).post("/api/leads").send(validLead);
      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(validLead.name);
      createdLeadId = res.body.data.id;
    });

    it("GET /api/leads - Protected list", async () => {
      const res = await request(app).get("/api/leads").set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it("PUT /api/leads/:id/status - Protected update", async () => {
      const res = await request(app)
        .put(`/api/leads/${createdLeadId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "Contacted" });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("Contacted");
    });
  });

  describe("Phase 6 - Cleanup", () => {
    it("DELETE /api/properties/:id - Protected delete", async () => {
      const res = await request(app)
        .delete(`/api/properties/${createdPropertyId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
    });

    it("DELETE /api/leads/:id - Protected delete", async () => {
      const res = await request(app)
        .delete(`/api/leads/${createdLeadId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
    });
  });
});
