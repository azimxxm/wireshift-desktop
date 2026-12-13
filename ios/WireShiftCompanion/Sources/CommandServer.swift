import Foundation
import Network

/// Listens on the phone's loopback only. The Mac reaches it through the USB cable
/// (usbmuxd forwards the connection to 127.0.0.1 on the phone); Wi-Fi neighbours can't.
final class CommandServer {
    private let model: CompanionModel
    private var listener: NWListener?
    private let queue = DispatchQueue(label: "wireshift.server")
    private static let maxLine = 4 * 1024 * 1024

    init(model: CompanionModel) {
        self.model = model
    }

    func start() {
        guard listener == nil else { return }
        do {
            let params = NWParameters.tcp
            params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: Wire.port)!)
            params.allowLocalEndpointReuse = true
            let listener = try NWListener(using: params)
            listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
            listener.stateUpdateHandler = { [weak self] state in
                if case .failed(let error) = state {
                    Task { @MainActor in self?.model.log("Server xatosi: \(error)") }
                    self?.restart()
                }
            }
            listener.start(queue: queue)
            self.listener = listener
        } catch {
            Task { @MainActor in self.model.log("Server ochilmadi: \(error)") }
        }
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    /// iOS kills listening sockets while the app is in the background; reopen when we come back.
    private func restart() {
        stop()
        queue.asyncAfter(deadline: .now() + 1) { [weak self] in self?.start() }
    }

    private func accept(_ connection: NWConnection) {
        let session = Session(connection: connection, model: model, queue: queue)
        session.start()
    }
}

/// One Mac connection: reads JSON lines and answers them in order.
/// `@unchecked Sendable`: buffer, busy and pending are only touched on `queue`.
private final class Session: @unchecked Sendable {
    private let connection: NWConnection
    private let model: CompanionModel
    private let queue: DispatchQueue
    private var buffer = Data()
    private var busy = false
    private var pending: [Data] = []
    private var keepAlive: Session?

    init(connection: NWConnection, model: CompanionModel, queue: DispatchQueue) {
        self.connection = connection
        self.model = model
        self.queue = queue
    }

    func start() {
        keepAlive = self
        connection.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                Task { @MainActor in self?.model.macConnected(true) }
            case .failed, .cancelled:
                Task { @MainActor in self?.model.macConnected(false) }
                self?.keepAlive = nil
            default:
                break
            }
        }
        connection.start(queue: queue)
        receive()
    }

    private func receive() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] data, _, done, error in
            guard let self else { return }
            if let data { self.buffer.append(data) }
            self.splitLines()
            if done || error != nil {
                self.connection.cancel()
                return
            }
            self.receive()
        }
    }

    private func splitLines() {
        while let newline = buffer.firstIndex(of: UInt8(ascii: "\n")) {
            let line = buffer[buffer.startIndex..<newline]
            buffer.removeSubrange(buffer.startIndex...newline)
            if !line.isEmpty { pending.append(Data(line)) }
        }
        if buffer.count > 4 * 1024 * 1024 { buffer.removeAll() }
        runNext()
    }

    private func runNext() {
        guard !busy, !pending.isEmpty else { return }
        busy = true
        let line = pending.removeFirst()
        Task { [self] in
            let reply = await Handler.handle(line, model: model) { event in self.send(event) }
            self.send(reply)
            self.queue.async {
                self.busy = false
                self.runNext()
            }
        }
    }

    private func send(_ data: Data) {
        connection.send(content: data, completion: .contentProcessed { _ in })
    }
}
