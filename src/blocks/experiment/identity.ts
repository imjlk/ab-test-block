import {
	collectPersistentBlockIdentityRepairs,
	type PersistentBlockIdentityNode,
	type PersistentBlockIdentityRepair,
} from '@wp-typia/block-runtime/identifiers';
import { generateBlockInstanceId, generateExperimentId } from '../../lib/ids';
import { getDefaultPreviewQueryKey } from '../../lib/experiment';
import type { AbTestExperimentAttributes } from '../../types';

// Gutenberg returns an immutable tree. All experiment selectors in the same
// document revision must agree on which IDs are reserved, including nested ones.
const byTree = new WeakMap<
	readonly PersistentBlockIdentityNode[],
	Map< string, PersistentBlockIdentityRepair >
>();

export function getExperimentRepair(
	blocks: readonly PersistentBlockIdentityNode[],
	clientId: string
) {
	let repairs = byTree.get( blocks );
	if ( ! repairs ) {
		const changes = collectPersistentBlockIdentityRepairs( blocks, {
			blockName: 'abtest-block/test',
			attributeName: 'blockInstanceId',
			duplicateDetection: true,
			prefix: 'abtest',
			generateId: generateBlockInstanceId,
		} );
		repairs = new Map(
			changes.map( ( change ) => [ change.clientId, change ] )
		);
		byTree.set( blocks, repairs );
	}
	return repairs.get( clientId );
}

// Only an actual copy starts a new experiment. Unique instances can share
// an experiment ID intentionally, even when they appear on the same page.
export function getDuplicateAttributes(
	blockInstanceId: string
): Partial< AbTestExperimentAttributes > {
	const experimentId = generateExperimentId( blockInstanceId );
	return {
		blockInstanceId,
		experimentId,
		previewQueryKey: getDefaultPreviewQueryKey( experimentId ),
		winnerMode: 'off',
		manualWinner: undefined,
	};
}
