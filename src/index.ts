import { app } from './app.js';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const port = Number(process.env.PORT) || 8000;
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/ticketMaster_lite?replicaSet=rs0&directConnection=true';

if (!process.env.ACCESS_TOKEN_SECRET || !process.env.REFRESH_TOKEN_SECRET) {
    throw new Error("Set ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET. See README.md.");
}

mongoose
    .connect(mongoUri)
    .then(async () => {
        const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
        if (!hello.setName && hello.msg !== "isdbgrid") {
            throw new Error("Booking requires a MongoDB replica set. Run docker compose up -d --wait.");
        }
        await Promise.all(Object.values(mongoose.models).map(model => model.init()));
        console.log("Connected to MongoDB");

        app.listen(port, (): void => {
            console.log(`Server is running at http://localhost:${port}`)
        });
    })
    .catch((error: Error): void => {
        console.error("Error connecting to MongoDB: ", error);
        process.exit(1);
    })