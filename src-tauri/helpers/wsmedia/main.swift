import Foundation

// Entry point. ImageCaptureCore delivers delegate callbacks on the main thread, so the tool runs
// on the main actor and spins the main run loop while waiting; heavy work runs in detached tasks.
let exitCode = MainActor.assumeIsolated {
    CLI.run(Array(CommandLine.arguments.dropFirst()))
}
exit(exitCode)

@MainActor
enum CLI {
    static func run(_ args: [String]) -> Int32 {
        Log.begin()
        do {
            let options = try Options.parse(args)
            switch options.command {
            case .help:
                FileHandle.standardError.write(Data((Options.usage + "\n").utf8))
            case .list:
                try JSONOutput.write(Commands.list(options))
            case .delete:
                try JSONOutput.write(Commands.delete(options))
            case .analyze:
                try JSONOutput.write(AnalyzeCommand.run(options))
            case .probe:
                try JSONOutput.write(ProbeCommand.run(options))
            case .compress:
                try JSONOutput.write(CompressCommand.run(options))
            case .airdrop:
                try JSONOutput.write(AirDropCommand.run(options))
            }
            return 0
        } catch let error as ToolError {
            Log.info("error (\(error.code)): \(error.message)")
            JSONOutput.writeError(error)
            return 1
        } catch {
            let wrapped = ToolError(code: "internal", message: ErrorText.describe(error))
            Log.info("error: \(wrapped.message)")
            JSONOutput.writeError(wrapped)
            return 1
        }
    }
}
