<?php
/** Run on a disposable site with the core language packs installed via wp eval-file. */
if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) {
	exit;
}

$abtb_block = WP_Block_Type_Registry::get_instance()->get_registered( 'abtest-block/test' );
$abtb_editor = $abtb_block->editor_script_handles[0];
$abtb_checked = array();
$abtb_start = determine_locale();
foreach ( get_available_languages() as $abtb_locale ) {
	$abtb_path = WP_LANG_DIR . '/plugins/wptypia-ab-test-block-' . $abtb_locale;
	if ( ! is_readable( $abtb_path . '.mo' ) ) {
		continue;
	}
	$abtb_switched = switch_to_locale( $abtb_locale );
	try {
		$abtb_data = json_decode( load_script_textdomain( $abtb_editor, 'wptypia-ab-test-block' ), true );
		$abtb_messages = $abtb_data['locale_data']['messages'] ?? array();
		if ( determine_locale() !== $abtb_locale || ( $abtb_messages['']['lang'] ?? '' ) !== $abtb_locale ) {
			WP_CLI::error( 'Missing editor catalog for ' . $abtb_locale );
		}
		if ( 'manual winner' === __( 'manual winner', 'wptypia-ab-test-block' )
			|| 'A/B Test' === _x( 'A/B Test', 'block title', 'wptypia-ab-test-block' )
			|| __( 'Subscribe free', 'wptypia-ab-test-block' ) !== ( $abtb_messages['Subscribe free'][0] ?? null )
			|| empty( $abtb_messages['Only totals for this block are shared with visitors and enabled analytics tools.'][0] )
			|| count( $abtb_messages ) < 300 ) {
			WP_CLI::error( 'Mismatch between block metadata, PHP and script translations for ' . $abtb_locale );
		}
		$abtb_checked[] = $abtb_locale;
	} finally {
		if ( $abtb_switched ) {
			restore_previous_locale();
		}
	}
}
if ( ! $abtb_checked || determine_locale() !== $abtb_start ) {
	WP_CLI::error( 'Install test languages and verify locale restoration.' );
}
if ( false !== apply_filters( 'load_script_translation_file', false, $abtb_editor, 'wptypia-ab-test-block' )
	|| 'global.json' !== apply_filters( 'load_script_translation_file', 'global.json', $abtb_editor, 'wptypia-ab-test-block' )
	|| false !== apply_filters( 'load_script_translation_file', false, 'other', 'wptypia-ab-test-block' )
	|| false !== apply_filters( 'load_script_translation_file', false, $abtb_editor, 'other' ) ) {
	WP_CLI::error( 'A catalog took precedence over a language pack or an unrelated script.' );
}
WP_CLI::success( 'Localized PHP, block metadata and editor catalogs passed for ' . implode( ', ', $abtb_checked ) );
