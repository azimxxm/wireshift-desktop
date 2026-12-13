import Photos
import SwiftUI

/// The four screens the user sees, each with its own illustration (Assets: waiting, connected, permission, ready).
enum Screen: Equatable {
    case needsPermission, justAllowed, waiting, connected

    var image: String {
        switch self {
        case .needsPermission: return "permission"
        case .justAllowed: return "ready"
        case .waiting: return "waiting"
        case .connected: return "connected"
        }
    }

    var title: String {
        switch self {
        case .needsPermission: return "Rasmlarga ruxsat kerak"
        case .justAllowed: return "Ruxsat berildi"
        case .waiting: return "Mac kutilmoqda"
        case .connected: return "Mac'ga ulangan"
        }
    }

    var subtitle: String {
        switch self {
        case .needsPermission:
            return "Mac'dan kelgan rasm va videolarni Rasmlarga saqlash va siz tanlaganlarini o'chirish uchun to'liq ruxsat kerak."
        case .justAllowed:
            return "Hammasi tayyor. Endi iPhone'ni kabel bilan Mac'ga ulang."
        case .waiting:
            return "iPhone'ni kabel bilan Mac'ga ulang va Mac'da WireShift'ni oching."
        case .connected:
            return "Ish tugaguncha ilovani ekranda ochiq qoldiring."
        }
    }

    var tint: Color {
        switch self {
        case .needsPermission: return .orange
        case .justAllowed, .connected: return .green
        case .waiting: return .secondary
        }
    }
}

struct ContentView: View {
    @ObservedObject var model: CompanionModel
    @State private var justAllowed = false
    /// how long the "allowed" picture stays before the normal waiting screen
    private static let allowedPause: Duration = .seconds(3)

    private var screen: Screen {
        if model.permission != .authorized { return .needsPermission }
        if model.connected { return .connected }
        return justAllowed ? .justAllowed : .waiting
    }

    var body: some View {
        VStack(spacing: 20) {
            Spacer(minLength: 12)
            Image(screen.image)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: 320)
                .id(screen.image)
                .transition(.opacity.combined(with: .scale(scale: 0.96)))
            VStack(spacing: 8) {
                HStack(spacing: 8) {
                    Circle().fill(screen.tint).frame(width: 8, height: 8)
                    Text(screen.title).font(.title2.weight(.semibold))
                }
                Text(screen.subtitle)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if screen == .needsPermission { permissionButtons }
            if let task = model.task { work(task) }
            Spacer(minLength: 12)
            if !model.history.isEmpty { historyList }
            if let expires = model.expires {
                Text("Imzo muddati: \(expires.formatted(date: .abbreviated, time: .omitted))")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
            }
        }
        .padding(24)
        .animation(.easeInOut(duration: 0.35), value: screen)
        .preferredColorScheme(.dark)
        .onChange(of: model.permission) { old, now in
            guard old != .authorized, now == .authorized else { return }
            justAllowed = true
            Task {
                try? await Task.sleep(for: Self.allowedPause)
                justAllowed = false
            }
        }
    }

    private var permissionButtons: some View {
        VStack(spacing: 8) {
            if model.permission == .notDetermined {
                Button("Ruxsat berish") { Task { await model.askPermission() } }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
            } else {
                Button("Sozlamalarni ochish") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                Text("Photos → Full Access ni tanlang.").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private func work(_ task: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(task).font(.callout)
            if model.total > 0 {
                ProgressView(value: Double(model.done), total: Double(model.total))
            } else {
                ProgressView().frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(16)
        .background(.quaternary, in: RoundedRectangle(cornerRadius: 14))
    }

    private var historyList: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(model.history, id: \.self) { line in
                Text(line).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
