import type { Socket } from 'socket.io-client';

type HandlerMap = Record<string, Set<(...args: any[]) => void>>;

const createHandlerMap = (): HandlerMap => Object.create(null);

let handlerMap: HandlerMap = createHandlerMap();

const createMockSocket = (): Socket & {
  emit: jest.Mock;
  on: jest.Mock;
  off: jest.Mock;
  disconnect: jest.Mock;
  connect: jest.Mock;
} => {
  handlerMap = createHandlerMap();

  return {
    id: 'socket-id',
    connected: true,
    emit: jest.fn(),
    on: jest.fn((event: string, handler: (...args: any[]) => void) => {
      if (!handlerMap[event]) {
        handlerMap[event] = new Set();
      }
      handlerMap[event].add(handler);
      return mockSocket;
    }),
    off: jest.fn((event: string, handler?: (...args: any[]) => void) => {
      if (handler) {
        handlerMap[event]?.delete(handler);
      } else {
        delete handlerMap[event];
      }
      return mockSocket;
    }),
    disconnect: jest.fn(),
    connect: jest.fn(),
  } as unknown as Socket & {
    emit: jest.Mock;
    on: jest.Mock;
    off: jest.Mock;
    disconnect: jest.Mock;
    connect: jest.Mock;
  };
};

let mockSocket = createMockSocket();

jest.mock('socket.io-client', () => ({
  io: jest.fn(() => mockSocket),
}));

const loadSocket = async () => {
  jest.resetModules();
  mockSocket = createMockSocket();
  const module = await import('@/lib/socket');
  return module.socket;
};

const triggerServerEvent = (event: string, payload: any) => {
  handlerMap[event]?.forEach(handler => handler(payload));
};

describe('socket library', () => {
  let logSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeAll(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterAll(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('resolves handshake when server responds with success', async () => {
    jest.useFakeTimers();
    const socket = await loadSocket();
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();

    const handshake = socket.sendHandshake('123', 'Avery');

    expect(mockSocket.emit).toHaveBeenCalledWith('message', {
      type: 'HANDSHAKE',
      body: JSON.stringify({ pin: '123', name: 'Avery' }),
    });
    const [[, handler]] = mockSocket.on.mock.calls.filter(call => call[0] === 'message');
    handlerMap['message'] = new Set([handler]);

    triggerServerEvent('message', {
      type: 'HANDSHAKE',
      body: JSON.stringify({ success: true, studentId: 'stu-1' }),
    });

    await expect(handshake).resolves.toEqual({ success: true, studentId: 'stu-1' });
    expect(mockSocket.off).toHaveBeenCalledWith('message', handler);
  });

  it('rejects handshake when backend reports failure', async () => {
    jest.useFakeTimers();
    const socket = await loadSocket();

    mockSocket.on.mockClear();
    mockSocket.off.mockClear();

    const handshake = socket.sendHandshake('999', 'Taylor');
    const [[, handler]] = mockSocket.on.mock.calls.filter(call => call[0] === 'message');
    handlerMap['message'] = new Set([handler]);

    triggerServerEvent('message', {
      type: 'HANDSHAKE',
      body: JSON.stringify({ success: false, reason: 'Pin invalid' }),
    });

    await expect(handshake).rejects.toThrow('Pin invalid');
    expect(mockSocket.off).toHaveBeenCalledWith('message', handler);
  });

  it('rejects handshake on parse error', async () => {
    jest.useFakeTimers();
    const socket = await loadSocket();

    mockSocket.on.mockClear();
    const handshake = socket.sendHandshake('888', 'Jordan');
    const [[, handler]] = mockSocket.on.mock.calls.filter(call => call[0] === 'message');
    handlerMap['message'] = new Set([handler]);

    triggerServerEvent('message', {
      type: 'HANDSHAKE',
      body: '{invalid',
    });

    await expect(handshake).rejects.toBeInstanceOf(SyntaxError);
  });

  it('rejects handshake on timeout when no response arrives', async () => {
    jest.useFakeTimers();
    const socket = await loadSocket();

    const handshake = socket.sendHandshake('555', 'Morgan');
    jest.advanceTimersByTime(5000);

    await expect(handshake).rejects.toThrow('timeout');
  });

  it('submits answers and resolves with acknowledgement', async () => {
    const socket = await loadSocket();

    mockSocket.emit.mockImplementation((_event, _payload, ack) => {
      ack({ success: true, score: 80 });
    });

    const result = await socket.submitAnswer({ choice: 2 });
    expect(result).toEqual({ success: true, score: 80 });
    expect(mockSocket.emit).toHaveBeenCalledWith('PM_SUBM', { choice: 2 }, expect.any(Function));
  });

  it('returns backend response even if submit acknowledgement lacks success flag', async () => {
    const socket = await loadSocket();

    mockSocket.emit.mockImplementation((_event, _payload, ack) => {
      ack({ success: false, message: 'Queued' });
    });

    const result = await socket.submitAnswer({ choice: 1 });
    expect(result).toEqual({ success: false, message: 'Queued' });
  });

  it('proxies on, off and emit helpers', async () => {
    const socket = await loadSocket();
    const handler = jest.fn();

    socket.on('CUSTOM', handler);
    expect(mockSocket.on).toHaveBeenCalledWith('CUSTOM', handler);

    socket.off('CUSTOM', handler);
    expect(mockSocket.off).toHaveBeenCalledWith('CUSTOM', handler);

    socket.emit('PING', { ok: true }, handler);
    expect(mockSocket.emit).toHaveBeenCalledWith('PING', { ok: true }, handler);
  });

  it('exposes connection helpers and metadata', async () => {
    const socket = await loadSocket();

    expect(socket.isConnected()).toBe(true);
    expect(socket.getSocketId()).toBe('socket-id');

    socket.disconnect();
    expect(mockSocket.disconnect).toHaveBeenCalled();

    socket.reconnect();
    expect(mockSocket.connect).toHaveBeenCalled();
  });
});
