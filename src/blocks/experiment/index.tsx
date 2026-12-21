import {
	registerScaffoldBlockType,
	type BlockConfiguration,
} from '@wp-typia/block-types/blocks/registration';

import Edit from './edit';
import Save from './save';
import metadata from './block.json';
import './primary-cta-toolbar';
import './editor-ui-store';
import './dashboard-menu';
import './editor.scss';
import './style.scss';

import type { AbTestExperimentAttributes } from '../../types';

// PHP supplies translated block metadata and the localized inserter example.
const settings = {
	edit: Edit,
	save: Save,
} satisfies Pick<
	BlockConfiguration< AbTestExperimentAttributes >,
	'edit' | 'save'
>;
registerScaffoldBlockType< AbTestExperimentAttributes >(
	metadata.name,
	settings
);
