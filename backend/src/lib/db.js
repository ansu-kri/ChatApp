const mongoose = require('mongoose');

const connectDB = async () => {
    const uri = process.env.MONGO_URL || process.env.MONGO_URI;
    if (!uri) throw new Error("MONGO_URL or MONGO_URI is not set");

    const options = process.env.DATABASE_NAME
        ? { dbName: process.env.DATABASE_NAME }
        : undefined;
    await mongoose.connect(uri, options);
    console.log("MongoDB connected");
};

module.exports = connectDB