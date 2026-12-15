import { api } from "@/server/api";
import { listBookings, requestBooking, zBooking, zBookingQuery } from "@/server/services/vehicles";

export const GET = api({ query: zBookingQuery }, ({ ctx, query }) => listBookings(ctx, query));
export const POST = api({ body: zBooking, status: 201 }, ({ ctx, body }) => requestBooking(ctx, body));
