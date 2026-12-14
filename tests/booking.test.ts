import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import mongoose from "mongoose";
import { app } from "../src/app.js";

test("booking API", async t => {
    process.env.ACCESS_TOKEN_SECRET = randomUUID();
    process.env.REFRESH_TOKEN_SECRET = randomUUID();
    await mongoose.connect("mongodb://127.0.0.1:27018/?replicaSet=rs0&directConnection=true", {
        dbName: "tickets_test_" + randomUUID(), serverSelectionTimeoutMS: 5000
    });
    t.after(async () => {
        try { await mongoose.connection.dropDatabase(); }
        finally { await mongoose.disconnect(); }
    });
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => { server.close(); });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/v1/`;
    async function api(path: string, token = "", body?: object) {
        const response = await fetch(base + path, {
            method: body ? "POST" : "GET",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify(body)
        });
        return { status: response.status, data: (await response.json()).data };
    }
    async function login(username: string, role = "BUYER") {
        const credentials = { username, password: "test-password" };
        assert.equal((await api("users/registerUser", "", {
            ...credentials, email: username + "@example.com", role
        })).status, 201);
        const login = await api("users/login", "", credentials);
        assert.equal(login.status, 200);
        return login.data.access_token;
    }
    const organizer = await login("host", "ORGANIZER");
    const buyers = await Promise.all([login("alice"), login("bob")]);
    async function create(name: string, totalCapacity: number) {
        const event = await api("events/createEvent", organizer, {
            name, totalCapacity, price: 10, date: new Date(Date.now() + 86400000)
        });
        assert.equal(event.status, 201);
        const list = await api("events/getEvents");
        const id = list.data.find((e: {name: string}) => e.name === name)._id;
        assert.equal(id, event.data._id);
        return id;
    }
    const buy = (eventId: string, index: number, idempotencyKey = randomUUID()) =>
        api("tickets/buyTicket", buyers[index % 2], { eventId, idempotencyKey });

    await t.test("malformed ID returns 400", async () => {
        assert.equal((await buy("invalid", 0)).status, 400);
    });
    await t.test("duplicate key rolls back inventory", async () => {
        const id = await create("Duplicate", 2);
        const key = randomUUID();
        assert.equal((await buy(id, 0, key)).status, 201);
        assert.equal((await buy(id, 0, key)).status, 409);
        assert.equal((await api("events/getEventById/" + id)).data.availableTickets, 1);
        assert.equal((await api("tickets/getAllTickets", buyers[0])).data[0].eventId.name, "Duplicate");
        assert.equal((await api("tickets/getAllTickets", buyers[1])).data.length, 0);
    });
    for (const seats of [1, 10]) {
        await t.test(`concurrent purchases for ${seats} seats`, async () => {
            const id = await create("Race " + seats, seats);
            const results = await Promise.all(Array.from({ length: Math.max(2, seats) }, (_, i) => buy(id, i)));
            assert.deepEqual(results.map(r => r.status).sort(), seats === 1 ? [201, 409] : Array(10).fill(201));
            assert.equal((await api("events/getEventById/" + id)).data.availableTickets, 0);
            assert.equal(await mongoose.model("Ticket").countDocuments({ eventId: id }), seats);
        });
    }
});
