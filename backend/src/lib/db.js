const mongoose = require('mongoose');

const connectDB = async () => {
    const uri = process.env.MONGO_URL || process.env.MONGO_URI;
    if (!uri) throw new Error("MONGO_URL or MONGO_URI is not set");

    const options = process.env.DATABASE_NAME
        ? { dbName: process.env.DATABASE_NAME }
        : {};
    options.serverSelectionTimeoutMS = 10000;
    try {
        await mongoose.connect(uri, options);
        console.log("MongoDB connected");
    } catch (error) {
        throw new Error(`MongoDB connection failed: ${error.message}`);
    }
};

module.exports = connectDB