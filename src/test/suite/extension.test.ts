import * as assert from 'assert';
import * as vscode from 'vscode';
import { SinonStub, stub } from 'sinon';

suite('Extension Test Suite', () => {
	vscode.window.showInformationMessage('Start all tests.');

	let showInformationMessageStub: SinonStub;
	let showErrorMessageStub: SinonStub;

	setup(() => {
		showInformationMessageStub = stub(vscode.window, 'showInformationMessage');
		showErrorMessageStub = stub(vscode.window, 'showErrorMessage');
	});

	teardown(() => {
		showInformationMessageStub.restore();
		showErrorMessageStub.restore();
	});

	test('Sample test', () => {
		assert.strictEqual(-1, [1, 2, 3].indexOf(5));
		assert.strictEqual(-1, [1, 2, 3].indexOf(0));
	});

	test('Test validateRule command with valid rule', async () => {
		const document = await vscode.workspace.openTextDocument({
			language: 'rules',
			content: `
- rule: Test Rule
  desc: This is a test rule.
  condition: evt.type = open
  output: "File opened"
  priority: INFO
`
		});

		await vscode.window.showTextDocument(document);
		await vscode.commands.executeCommand('vscode-falco.validateRule');
		assert.ok(showInformationMessageStub.calledWith('Ok'));
	});

	test('Test validateRule command with invalid rule', async () => {
		const document = await vscode.workspace.openTextDocument({
			language: 'rules',
			content: `
- rule: Test Rule
  desc: This is a test rule.
  condition: evt.type = open
  output: "File opened"
`
		});

		await vscode.window.showTextDocument(document);
		await vscode.commands.executeCommand('vscode-falco.validateRule');
		assert.ok(showErrorMessageStub.called);
	});

	test('Test autocompletion for top-level snippets', async () => {
		const document = await vscode.workspace.openTextDocument({
			language: 'rules',
			content: ''
		});

		const position = new vscode.Position(0, 0);
		const completionList = await vscode.commands.executeCommand<vscode.CompletionList>(
			'vscode.executeCompletionItemProvider',
			document.uri,
			position
		);

		assert.ok(completionList.items.some(item => item.label === '- rule'));
		assert.ok(completionList.items.some(item => item.label === '- list'));
		assert.ok(completionList.items.some(item => item.label === '- macro'));
	});

	test('Test autocompletion for field-class snippets', async () => {
		const document = await vscode.workspace.openTextDocument({
			language: 'rules',
			content: 'jevt.'
		});

		const position = new vscode.Position(0, 5);
		const completionList = await vscode.commands.executeCommand<vscode.CompletionList>(
			'vscode.executeCompletionItemProvider',
			document.uri,
			position
		);

		assert.ok(completionList.items.some(item => item.label === 'jevt.time'));
		assert.ok(completionList.items.some(item => item.label === 'jevt.rawtime'));
	});
});
