import mongoose from "mongoose";

export default function connectDB() {
  let uri = (process.env.MONGODB_URI || "").trim();
  if (!uri && process.env.DB_USERNAME && process.env.DB_PASSWORD) {
    uri = `mongodb+srv://${process.env.DB_USERNAME}:${process.env.DB_PASSWORD}@express-sandbox.m1fbp50.mongodb.net/sep-api-database?retryWrites=true&w=majority`;
  }
  if (!uri) {
    uri = "mongodb://127.0.0.1:27017/sep-api";
  }
  return mongoose.connect(uri);
}