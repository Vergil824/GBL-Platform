// This serves as a singleton socket for students
import { io, Socket } from 'socket.io-client'

let socket: Socket | null = null

export function getStudentSocket(): Socket {
    if (socket && socket.connected) return socket
    if (socket && !socket.connected) {
        socket.connect()
        return socket
    }
    socket = io('http://localhost:45231', {transports: ['websocket'], autoConnect: true})
    return socket
}

export function closeStudentSocket() {
    if (socket) {
        socket.close()
        socket = null
    }
}
