<?php
/**
 * Plugin Name:       WPTypia A/B Test Block
 * Description:       Compare two or three versions of a headline, button or section. See clicks and choose a winner in the block editor.
 * Version:           1.0.0
 * Requires at least: 6.9
 * Requires PHP:      7.4
 * Author:            imjlk
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       wptypia-ab-test-block
 * Domain Path:       /languages
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AB_TEST_BLOCK_STORAGE_VERSION', '2.0.0' );
define( 'AB_TEST_BLOCK_PUBLIC_WRITE_TTL', HOUR_IN_SECONDS );
define( 'AB_TEST_BLOCK_WINNER_META_KEY', '_ab_test_block_winner_state' );

require_once __DIR__ . '/includes/experiment.php';
require_once __DIR__ . '/includes/delivery.php';
require_once __DIR__ . '/includes/stats.php';
require_once __DIR__ . '/includes/winners.php';
require_once __DIR__ . '/includes/rest.php';
require_once __DIR__ . '/includes/lifecycle.php';
require_once __DIR__ . '/includes/assignment.php';
require_once __DIR__ . '/includes/goals.php';
require_once __DIR__ . '/includes/dashboard.php';

function ab_test_block_load_store_support() {
	if ( function_exists( 'wc_get_order' ) ) {
		require_once __DIR__ . '/includes/store.php';
		ab_test_block_store_setup();
	}
}
add_action( 'plugins_loaded', 'ab_test_block_load_store_support' );

function ab_test_block_get_block_build_dir( $relative_path ) {
	$candidates = array(
		__DIR__ . '/build/' . $relative_path,
		__DIR__ . '/build/blocks/' . $relative_path,
	);

	foreach ( $candidates as $candidate ) {
		if ( file_exists( trailingslashit( $candidate ) . 'block.json' ) ) {
			return $candidate;
		}
	}

	return null;
}

function ab_test_block_get_api_schema_dir() {
	$candidates = array(
		__DIR__ . '/build/api-schemas',
		__DIR__ . '/build/blocks/api-schemas',
	);

	foreach ( $candidates as $candidate ) {
		if ( is_dir( $candidate ) ) {
			return $candidate;
		}
	}

	return null;
}

function ab_test_block_register_blocks() {
	$variant = ab_test_block_get_block_build_dir( 'variant' );
	$test    = ab_test_block_get_block_build_dir( 'experiment' );
	if ( ! $variant || ! $test ) {
		return;
	}
	$child = register_block_type( $variant );
	// Defer child rendering so inactive dynamic content has no side effects.
	$parent = register_block_type( $test, array( 'skip_inner_blocks' => true ) );

	// Translate only the sample shown in the inserter. Never rewrite stored blocks.
	if ( $parent && $child && isset( $parent->example['innerBlocks'] ) ) {
		$parent->example['attributes']['experimentLabel'] = __( 'Newsletter button copy', 'wptypia-ab-test-block' );
		foreach ( $parent->example['innerBlocks'] as $index => $sample ) {
			$sample['innerBlocks'][0]['attributes']['content'] = __( 'What’s for dinner this week?', 'wptypia-ab-test-block' );
			$sample['innerBlocks'][1]['attributes']['content'] = __( 'Every Sunday, get one seasonal recipe and a short shopping list in your inbox.', 'wptypia-ab-test-block' );
			$sample['innerBlocks'][2]['innerBlocks'][0]['attributes']['text'] = 0 === $index
				? __( 'Subscribe free', 'wptypia-ab-test-block' )
				: __( 'Send me the recipes', 'wptypia-ab-test-block' );
			$parent->example['innerBlocks'][ $index ] = $sample;
		}
		$child->example = $parent->example['innerBlocks'][0];
	}
}

/**
 * Core tries the WordPress.org language pack first. Only supply the bundled
 * editor catalog on its final lookup, when no language pack was found.
 */
function ab_test_block_editor_translation_file( $file, $handle, $domain ) {
	if ( false !== $file || 'wptypia-ab-test-block' !== $domain || 'abtest-block-test-editor-script' !== $handle ) {
		return $file;
	}
	$locale = determine_locale();
	if ( ! preg_match( '/^[a-zA-Z0-9_]+$/D', $locale ) ) {
		return $file;
	}
	$catalog = __DIR__ . '/languages/js/wptypia-ab-test-block-' . $locale . '-' . $handle . '.json';
	return is_readable( $catalog ) ? $catalog : $file;
}
add_filter( 'load_script_translation_file', 'ab_test_block_editor_translation_file', 10, 3 );

register_activation_hook( __FILE__, 'ab_test_block_maybe_install_storage' );
add_action( 'init', 'ab_test_block_ensure_storage_installed' );
add_action( 'init', 'ab_test_block_register_meta' );
add_action( 'init', 'ab_test_block_register_blocks' );
add_action( 'rest_api_init', 'ab_test_block_register_routes' );
