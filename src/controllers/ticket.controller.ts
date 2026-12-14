import { randomUUID } from "node:crypto";
import { Request, Response } from "express";
import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ApiError } from "../utils/ApiError.js";
import Event from "../models/event.model.js";
import Ticket, { Status } from "../models/ticket.model.js";
import { buyTicketSchema, BuyTicketSchema } from "../validators/ticket.validators.js";

const buyTicket = asyncHandler(async (req: Request, res: Response) => {
    const validateData: BuyTicketSchema = await buyTicketSchema.parseAsync(req.body);
    const { eventId, idempotencyKey } = validateData;
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiError(401, "Unauthorized");
    }

    try {
        const ticket = await mongoose.connection.transaction(async (session) => {
            const event = await Event.findOneAndUpdate(
                { _id: eventId, availableTickets: { $gt: 0 } },
                { $inc: { availableTickets: -1 } },
                { session, new: true }
            );
            if (!event) {
                const exists = await Event.exists({ _id: eventId }).session(session);
                throw exists ? new ApiError(409, "Sold Out.") : new ApiError(404, "Event does not exist.");
            }

            return Ticket.create([{
                eventId, userId, idempotencyKey,
                ticketCode: `TKT-${randomUUID()}`,
                purchasePrice: event.price,
                status: Status.VALID
            }], { session });
        }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });

        return res.status(201).json(new ApiResponse(201, ticket, "Ticket successfully created."));
    } catch (error) {
        if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
            throw new ApiError(409, "This transaction has already been processed");
        }
        throw error;
    }
});

const getUserTickets = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user._id;

    if(!userId) {
        throw new ApiError(401, "Unauthorized");
    }

    const tickets = await Ticket.find({
        userId: userId
    }).populate("eventId", "name date").sort({ createdAt: -1 });

    return res.status(200).json(
        new ApiResponse(200, tickets, "User tickets fetched successfully.")
    );
});

export{ 
    buyTicket,
    getUserTickets
};