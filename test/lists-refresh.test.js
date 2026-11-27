const {expect} = require('chai');
const AnyList = require('../lib/index');

// Offline: no login, no websocket. getLists() is stubbed.
const sleep = ms => new Promise(resolve => {
	setTimeout(resolve, ms);
});

function makeClient({fail = false} = {}) {
	const client = new AnyList({email: 'test@example.com', password: 'x'});
	client._listsRefreshDelayMs = 20;
	client._listsRefreshMinIntervalMs = 100;
	client.refreshes = 0;
	client.getLists = async () => {
		client.refreshes++;
		if (fail) {
			throw new Error('Response code 429 (Too Many Requests)');
		}

		return [];
	};

	return client;
}

describe('refresh-shopping-lists handling', () => {
	let client;
	afterEach(() => client.teardown());

	it('collapses a burst of messages into one refresh', async () => {
		client = makeClient();
		const updates = [];
		client.on('lists-update', lists => updates.push(lists));

		for (let i = 0; i < 10; i++) {
			client._scheduleListsRefresh();
		}

		expect(client.refreshes).to.equal(0);
		await sleep(50);
		expect(client.refreshes).to.equal(1);
		expect(updates).to.have.length(1);
	});

	it('refreshes at most once per minimum interval, then catches up', async () => {
		client = makeClient();
		client._scheduleListsRefresh();
		await sleep(40);
		expect(client.refreshes).to.equal(1);

		client._scheduleListsRefresh(); // Arrives inside the interval
		await sleep(40);
		expect(client.refreshes).to.equal(1);
		await sleep(80);
		expect(client.refreshes).to.equal(2);
	});

	it('survives a failed refresh instead of rejecting', async () => {
		client = makeClient({fail: true});
		const unhandled = [];
		const onUnhandled = error => unhandled.push(error);
		process.on('unhandledRejection', onUnhandled);
		try {
			client._scheduleListsRefresh();
			await sleep(50);
		} finally {
			process.off('unhandledRejection', onUnhandled);
		}

		expect(client.refreshes).to.equal(1);
		expect(unhandled).to.be.empty;
	});

	it('cancels a scheduled refresh on teardown', async () => {
		client = makeClient();
		client._scheduleListsRefresh();
		client.teardown();
		await sleep(50);
		expect(client.refreshes).to.equal(0);
	});
});
