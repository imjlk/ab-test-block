import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createI18n, sprintf } from '@wordpress/i18n';
import { locales, catalogPath } from '../scripts/locales';

test( 'directory artwork uses 20 different locales and 7 matching screenshot numbers', () => {
	assert.equal(
		new Set( locales.map( ( locale ) => locale.code ) ).size,
		20
	);
	for ( const prefix of [
		'banner-772x250',
		'banner-1544x500',
		'screenshot-1',
		'screenshot-2',
		'screenshot-3',
		'screenshot-4',
		'screenshot-5',
		'screenshot-6',
		'screenshot-7',
	] ) {
		const images = new Set(
			locales.map( ( { suffix } ) =>
				fs.readFileSync(
					'.wordpress-org/' + prefix + suffix + '.png',
					'base64'
				)
			)
		);
		assert.equal(
			images.size,
			locales.length,
			'Duplicate artwork for ' + prefix
		);
	}
} );

test( 'editor catalogs resolve in WordPress i18n, including every reporting period and positional placeholder', () => {
	for ( const { code, suffix } of locales ) {
		if ( ! suffix ) {
			continue;
		}
		const messages = JSON.parse(
			fs.readFileSync( catalogPath( code ), 'utf8' )
		).locale_data.messages;
		const t = createI18n( messages, 'wptypia-ab-test-block' );
		assert.equal( messages[ '' ].lang, code );
		assert.notEqual(
			t.__( 'View results', 'wptypia-ab-test-block' ),
			'View results'
		);
		assert.notEqual(
			t.__( 'Subscribe free', 'wptypia-ab-test-block' ),
			'Subscribe free'
		);
		for ( const message of [
			'Check the reporting period and minimum counts.',
			'WordPress returned an invalid report. Refresh the page and try again.',
			'Daily results (UTC)',
			'Apply winner',
			'A/B experiments',
			'Schedule and goals',
			'Winner metric',
			'Test audience',
			'Restore experiment',
			'Sample size planner',
			'Traffic check (SRM)',
			'Book a demo',
			'Download the guide',
			'Referring domain',
			'Minimum conversions per variant',
			'Net product sales',
			'Shared page cache',
			'Experiment checks',
			'Quick button test',
			'Edit buttons together',
			'Update buttons',
			'Replace sample links',
			'CTR intervals overlap. Keep testing.',
		] ) {
			assert.ok(
				messages[ message ]?.[ 0 ] &&
					messages[ message ][ 0 ] !== message,
				code + ' ' + message
			);
		}
		for ( const n of [ 0, 1, 2, 3, 5, 11, 14, 21, 22, 30, 101 ] ) {
			/* translators: %d is the number of days in the reporting window. */
			const period = t._n(
				'Last %d day',
				'Last %d days',
				n,
				'wptypia-ab-test-block'
			);
			assert.ok( messages[ 'Last %d day' ].includes( period ), code );
			assert.ok( sprintf( period, n ).includes( String( n ) ), code );
		}
		const details = sprintf(
			/* translators: 1 and 2: impressions and target, 3 and 4: clicks and target, 5: click-through rate. */
			t.__(
				'Impressions %1$d / %2$d, clicks %3$d / %4$d, CTR %5$s',
				'wptypia-ab-test-block'
			),
			101,
			202,
			303,
			404,
			'9.6%'
		);
		for ( const value of [ '101', '202', '303', '404', '9.6%' ] ) {
			assert.ok( details.includes( value ), code );
		}
	}
} );
