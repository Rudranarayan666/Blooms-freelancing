import 'server-only'
import mongoose from 'mongoose'

/**
 * Cached Mongoose connection so hot-reloads and serverless invocations reuse a
 * single connection instead of opening a new one on every request.
 */

type MongooseCache = {
  conn: typeof mongoose | null
  promise: Promise<typeof mongoose> | null
}

declare global {
  var _mongoose: MongooseCache | undefined
}

const cache: MongooseCache = global._mongoose ?? { conn: null, promise: null }
if (!global._mongoose) global._mongoose = cache

export async function connectToDatabase() {
  const uri = process.env.MONGODB_URI?.trim()
  if (!uri) {
    throw new Error('MONGODB_URI is not set')
  }

  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn
  if (mongoose.connection.readyState !== 1) {
    cache.conn = null
  }

  if (!cache.promise) {
    cache.promise = mongoose.connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 20000,
    })
  }

  try {
    cache.conn = await cache.promise
  } catch (error) {
    cache.promise = null
    throw error
  }

  return cache.conn
}

export async function pingDatabase(): Promise<boolean> {
  const conn = await connectToDatabase()
  const db = conn.connection.db
  if (!db) return false
  const result = await db.admin().ping()
  return Boolean(result?.ok)
}
