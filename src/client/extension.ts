
import * as path from 'path';
import { workspace, ExtensionContext } from 'vscode';
import * as vscode from 'vscode';

import {
	LanguageClient,
	LanguageClientOptions,
	ServerOptions,
	TransportKind
} from 'vscode-languageclient/node';

let client: LanguageClient;

export function activate(context: ExtensionContext) {
	// The server is implemented in node
	const serverModule = context.asAbsolutePath(
		path.join('out', 'server', 'server.js')
	);
	// The debug options for the server
	// --inspect=6009: runs the server in Node's Inspector mode so VS Code can attach to the server for debugging
	const debugOptions = { execArgv: ['--nolazy', '--inspect=6009'] };

	// If the extension is launched in debug mode then the debug server options are used
	// Otherwise the run options are used
	const serverOptions: ServerOptions = {
		run: { module: serverModule, transport: TransportKind.ipc },
		debug: {
			module: serverModule,
			transport: TransportKind.ipc,
			options: debugOptions
		}
	};

	// Options to control the language client
	const clientOptions: LanguageClientOptions = {
		// Register the server for plain text documents
		documentSelector: [{ scheme: 'file', language: 'rules' }],
		synchronize: {
			// Notify the server about file changes to '.clientrc files contained in the workspace
			fileEvents: workspace.createFileSystemWatcher('**/.clientrc')
		}
	};

	// Create the language client and start the client.
	client = new LanguageClient(
		'languageServerExample',
		'Language Server Example',
		serverOptions,
		clientOptions
	);

	// Start the client. This will also launch the server
	client.start();

	let disposable = vscode.commands.registerCommand('vscode-falco.validateRule', async () => {
		// The code you place here will be executed every time your command is executed
		var vscode = require("vscode");
		var path = require("path");
		var currentlyOpenTabFilePath = vscode.window.activeTextEditor.document.fileName;
		var cotfn = path.basename(currentlyOpenTabFilePath);
		var cotfp = path.dirname(currentlyOpenTabFilePath);

		const ruleContainerExport = 'eval $(docker-machine env default)';
		const ruleValidatorCmd = `docker run -v ${cotfp}:/rule --rm falcosecurity/falco-no-driver:latest falco -V ./rule/${cotfn} > validaterule.out`;
		const ruleRemoveResultCmd = 'rm -f validaterule.out';

		const terminal = vscode.window.createTerminal(`Rule Validation`);
		terminal.sendText(ruleContainerExport);
		terminal.sendText(ruleRemoveResultCmd);
		terminal.sendText(ruleValidatorCmd);

		const uri = vscode.Uri.parse(`${cotfp}/validaterule.out`);

		let exists = false;
		let text = '';
		while (!exists) {
			try {
				await vscode.workspace.fs.stat(uri);
				//text = vscode.window.showTextadoument(uri, { viewColumn: vscode.ViewColumn.Beside });
				let f = await vscode.workspace.fs.readFile(uri);
				text = await f.toString();
				if (text !== '') {
					exists = true;
				}
			} catch {
				exists = false;
			}
		}
		terminal.sendText(ruleRemoveResultCmd);
		if (text.trim() === 'Ok') {
			vscode.window.showInformationMessage(text);
		} else {
			vscode.window.showErrorMessage(text);
		}
		//let r = vscode.workspace.getConfiguration('falcoRules').get('editor.background');
	});

	context.subscriptions.push(disposable);
}

export function deactivate(): Thenable<void> | undefined {
	if (!client) {
		return undefined;
	}
	return client.stop();
}
