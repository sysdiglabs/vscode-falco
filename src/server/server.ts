
import {
	createConnection,
	TextDocuments,
	ProposedFeatures,
	InitializeParams,
	DidChangeConfigurationNotification,
	CompletionItem,
	CompletionItemKind,
	TextDocumentPositionParams,
	TextDocumentSyncKind,
	InitializeResult,
	Diagnostic,
	DiagnosticSeverity,
	Hover,
	MarkupKind
} from 'vscode-languageserver/node';

import {
	TextDocument
} from 'vscode-languageserver-textdocument';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

// Create a connection for the server, using Node's IPC as a transport.
// Also include all preview / proposed LSP features.
const connection = createConnection(ProposedFeatures.all);

// Create a simple text document manager.
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

let hasConfigurationCapability = false;
let hasWorkspaceFolderCapability = false;
let hasDiagnosticRelatedInformationCapability = false;

connection.onInitialize((params: InitializeParams) => {
	const capabilities = params.capabilities;

	// Does the client support the `workspace/configuration` request?
	// If not, we fall back using global settings.
	hasConfigurationCapability = !!(
		capabilities.workspace && !!capabilities.workspace.configuration
	);
	hasWorkspaceFolderCapability = !!(
		capabilities.workspace && !!capabilities.workspace.workspaceFolders
	);
	hasDiagnosticRelatedInformationCapability = !!(
		capabilities.textDocument &&
		capabilities.textDocument.publishDiagnostics &&
		capabilities.textDocument.publishDiagnostics.relatedInformation
	);

	const result: InitializeResult = {
		capabilities: {
			textDocumentSync: TextDocumentSyncKind.Incremental,
			// Tell the client that this server supports code completion.
			completionProvider: {
				resolveProvider: true
			},
			hoverProvider: true
		}
	};
	if (hasWorkspaceFolderCapability) {
		result.capabilities.workspace = {
			workspaceFolders: {
				supported: true
			}
		};
	}
	return result;
});

connection.onInitialized(() => {
	if (hasConfigurationCapability) {
		// Register for all configuration changes.
		connection.client.register(DidChangeConfigurationNotification.type, undefined);
	}
	if (hasWorkspaceFolderCapability) {
		connection.workspace.onDidChangeWorkspaceFolders(_event => {
			connection.console.log('Workspace folder change event received.');
		});
	}
});

// The example settings
interface ExampleSettings {
	maxNumberOfProblems: number;
}

// The global settings, used when the `workspace/configuration` request is not supported by the client.
// Please note that this is not the case when using this server with the client provided in this example
// but could happen with other clients.
const defaultSettings: ExampleSettings = { maxNumberOfProblems: 1000 };
let globalSettings: ExampleSettings = defaultSettings;

// Cache the settings of all open documents
const documentSettings: Map<string, Thenable<ExampleSettings>> = new Map();

connection.onDidChangeConfiguration(change => {
	if (hasConfigurationCapability) {
		// Reset all cached document settings
		documentSettings.clear();
	} else {
		globalSettings = <ExampleSettings>(
			(change.settings.languageServerExample || defaultSettings)
		);
	}

	// Revalidate all open text documents
	documents.all().forEach(validateTextDocument);
});

function getDocumentSettings(resource: string): Thenable<ExampleSettings> {
	if (!hasConfigurationCapability) {
		return Promise.resolve(globalSettings);
	}
	let result = documentSettings.get(resource);
	if (!result) {
		result = connection.workspace.getConfiguration({
			scopeUri: resource,
			section: 'languageServerExample'
		});
		documentSettings.set(resource, result);
	}
	return result;
}

// Only keep settings for open documents
documents.onDidClose(e => {
	documentSettings.delete(e.document.uri);
});

// The content of a text document has changed. This event is emitted
// when the text document first opened or when its content has changed.
documents.onDidChangeContent(change => {
	validateTextDocument(change.document);
});

async function validateTextDocument(textDocument: TextDocument): Promise<void> {
	const diagnostics: Diagnostic[] = [];
	try {
		const doc = yaml.load(textDocument.getText());

		if (Array.isArray(doc)) {
			for (const item of doc) {
				if (item.rule) {
					if (!item.desc) {
						diagnostics.push({
							severity: DiagnosticSeverity.Warning,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `Rule "${item.rule}" is missing a description.`,
							source: 'falco'
						});
					}
					if (!item.condition) {
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `Rule "${item.rule}" is missing a condition.`,
							source: 'falco'
						});
					}
					if (!item.output) {
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `Rule "${item.rule}" is missing an output.`,
							source: 'falco'
						});
					}
					if (!item.priority) {
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `Rule "${item.rule}" is missing a priority.`,
							source: 'falco'
						});
					}
				} else if (item.list) {
					if (!item.items) {
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `List "${item.list}" is missing items.`,
							source: 'falco'
						});
					}
				} else if (item.macro) {
					if (!item.condition) {
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: textDocument.positionAt(0),
								end: textDocument.positionAt(textDocument.getText().length)
							},
							message: `Macro "${item.macro}" is missing a condition.`,
							source: 'falco'
						});
					}
				}
			}
		}
	} catch (e) {
		diagnostics.push({
			severity: DiagnosticSeverity.Error,
			range: {
				start: textDocument.positionAt(0),
				end: textDocument.positionAt(textDocument.getText().length)
			},
			message: `Invalid YAML: ${(e as any).message}`,
			source: 'falco'
		});
	}

	// Send the computed diagnostics to VSCode.
	connection.sendDiagnostics({ uri: textDocument.uri, diagnostics });
}

connection.onDidChangeWatchedFiles(_change => {
	// Monitored files have change in VSCode
	connection.console.log('We received an file change event');
});

// This handler provides the initial list of the completion items.
connection.onCompletion(
	(_textDocumentPosition: TextDocumentPositionParams): CompletionItem[] => {
		// The pass parameter contains the position of the text document in
		// which code complete got requested. For the example we ignore this
		// info and always provide the same completion items.
		const topLevelSnippetsPath = path.resolve(__dirname, '../../snippets/top-level-snippets.json');
		const topLevelSnippets = JSON.parse(fs.readFileSync(topLevelSnippetsPath, 'utf8'));

		const fieldClassSnippetsPath = path.resolve(__dirname, '../../snippets/field-class-snippets.json');
		const fieldClassSnippets = JSON.parse(fs.readFileSync(fieldClassSnippetsPath, 'utf8'));

		const completionItems: CompletionItem[] = [];
		for (const key in topLevelSnippets) {
			if (Object.prototype.hasOwnProperty.call(topLevelSnippets, key)) {
				const snippet = topLevelSnippets[key];
				for (const item of snippet) {
					completionItems.push({
						label: item.prefix,
						kind: CompletionItemKind.Snippet,
						data: item.body,
						detail: item.description
					});
				}
			}
		}

		for (const key in fieldClassSnippets) {
			if (Object.prototype.hasOwnProperty.call(fieldClassSnippets, key)) {
				const snippet = fieldClassSnippets[key];
				for (const item of snippet) {
					completionItems.push({
						label: item.prefix,
						kind: CompletionItemKind.Snippet,
						data: item.body,
						detail: item.description
					});
				}
			}
		}

		return completionItems;
	}
);

// This handler resolves additional information for the item selected in
// the completion list.
connection.onCompletionResolve(
	(item: CompletionItem): CompletionItem => {
		if (item.data) {
			item.insertText = Array.isArray(item.data) ? item.data.join('\n') : item.data;
		}
		return item;
	}
);

connection.onHover(
	(params: TextDocumentPositionParams): Hover | null => {
		const document = documents.get(params.textDocument.uri);
		if (!document) {
			return null;
		}

		const position = params.position;
		const offset = document.offsetAt(position);
		const text = document.getText();
		const wordRange = getWordAt(text, offset);

		if (!wordRange) {
			return null;
		}

		const word = text.substring(wordRange.start, wordRange.end);
		let val = '';
		let ok = true;
		switch (word) {
			case 'rule':
				val = 'The conditions under which an alert should be generated. A rule is accompanied by a descriptive output string that is sent with the alert.\n\nFormat:\n- rule: A short, unique name for the rule.\n\nConvention: all initials capitalized.\n\nRequired';
				break;
			case 'list':
				val = 'Collection of items that can be included in rules, macros, or other lists. Unlike rules and macros, lists cannot be parsed as filtering expressions.\n\nFormat:\n- list: A short, unique name for the list.\n\nRequired';
				break;
			case 'items':
				val = 'The list of values.\n\nInline format:\n  items: [item1, item2, ...]\n\nMultiline format:\n  items:\n    - item1\n    - item2\n      ...';
				break;
			case 'macro':
				val = 'Rule condition snippets that can be re-used inside rules and even other macros. Macros provide a way to name common patterns and factor out redundancies in rules.';
				break;
			case 'condition':
				val = 'A filtering expression that is applied against events to check whether they match the rule.\n\nRequired';
				break;
			case 'desc':
				val = 'A longer description of what the rule detects.\n\nFormat:\n\n  desc: Rule description.\n\nConvention: Begins with \'Detect\' and ends with full stop.\n\nRequired';
				break;
			case 'output':
				val = 'Specifies the message that should be output if a matching event occurs, following the Sysdig output format syntax.\n\nRequired';
				break;
			case 'priority':
				val = 'A case-insensitive representation of the severity of the event. Should be one of the following: EMERGENCY, ALERT, CRITICAL, ERROR, WARNING, NOTICE, INFO, DEBUG.\n\nRequired';
				break;
			case 'enabled':
				val = 'If set to false, a rule is neither loaded nor matched against any events.\n\nDefault: true';
				break;
			case 'append':
				val = 'If set to true, the rule/list/macro will be appended to an existing rule/list/macro with the same name.\n\nWhen appending lists, items are added to the end of the list. When appending rules/macros, the additional text is appended to the condition: field of the rule/macro.\n\nDefault: false';
				break;
			case 'tags':
				val = 'A list of tags applied to the rule.\n\nInline format:\n  tags: [tag1, tag2, ...]\n\nMultiline format:\n  tags:\n    - tag1\n    - tag2\n      ...';
				break;
			case 'warn_evttypes':
				val = 'If set to false, Falco suppresses warnings related to a rule not having an event type.\n\nDefault: true';
				break;
			case 'skip-if-unknown-filter':
				val = 'If set to true, if a rule conditions contains a filtercheck, e.g. fd.some_new_field, that is not known to this version of Falco, Falco silently accepts the rule but does not execute it; if set to false, Falco repots an error and exists when finding an unknown filtercheck.\n\nDefault: false.';
				break;
			case 'source':
				val = 'Falco can consume events from different sources, and apply rules to these events to detect abnormal behavior. Currently Falco supports the following event sources: syscall, k8s_audit.';
				break;
			case 'EMERGENCY':
				val = 'An emergency condition.';
				break;
			case 'ALERT':
				val = 'An alert condition.';
				break;
			case 'CRITICAL':
				val = 'A critical condition.';
				break;
			case 'ERROR':
				val = 'An error condition. Typically a rule related to writing state (i.e. filesystem, etc.)';
				break;
			case 'WARNING':
				val = 'A warning condition. Typically a rule related to an unauthorized read of state (i.e. reading sensitive filees, etc.)';
				break;
			case 'NOTICE':
				val = 'A notice condition. Typically a rule related to unexpected behavior (spawning an unexpected shell in a container, opening an unexpected network connection, etc.)';
				break;
			case 'INFO':
				val = 'An info condition. Typically a rule related to behaving against good practices (unexpected privileged containers, containers with sensitive mounts, running interactive commands as root)';
				break;
			case 'DEBUG':
				val = 'A debug event.';
				break;
			default:
				ok = false;
				break;
		}
		if (ok) {
			return {
				contents: {
					kind: MarkupKind.Markdown,
					value: val
				}
			};
		}
		return null;
	}
);

function getWordAt(text: string, offset: number): { start: number; end: number } | null {
	const left = text.slice(0, offset + 1).search(/\S+$/);
	const right = text.slice(offset).search(/\s/);

	if (right < 0) {
		return { start: left, end: text.length };
	}

	return { start: left, end: offset + right };
}


// Make the text document manager listen on the connection
// for open, change and close text document events
documents.listen(connection);

// Listen on the connection
connection.listen();
