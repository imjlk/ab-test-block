import {
	registerScaffoldBlockType,
	type BlockConfiguration,
} from '@wp-typia/block-types/blocks/registration';

import Edit from './edit';
import Save from './save';
import metadata from './block.json';
import '../experiment/editor-ui-store';
import './editor.scss';

import type { AbTestVariantAttributes } from '../../types';

// PHP supplies translated block metadata and the localized inserter example.
const settings = {
	edit: Edit,
	save: Save,
} satisfies Pick<
	BlockConfiguration< AbTestVariantAttributes >,
	'edit' | 'save'
>;
registerScaffoldBlockType< AbTestVariantAttributes >( metadata.name, settings );
