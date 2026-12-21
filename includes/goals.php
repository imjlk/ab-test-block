<?php
/**
 * A same-site completion page can consume a pending conversion in the same tab.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** A successful signup can redirect to a normal block with an abtest-goal-* class. */
function ab_test_block_goal_marker( $html, $block ) {
	$class_name = $block['attrs']['className'] ?? '';
	if ( ! is_string( $class_name ) || false === strpos( $class_name, 'abtest-goal-' ) ||
		! preg_match( '/(?:^|\s)abtest-goal-([a-z0-9_-]{1,48})(?:\s|$)/D', $class_name, $match ) ||
		is_admin() || is_preview() || is_feed() || wp_is_serving_rest_request() || ! ab_test_block_is_tracking_enabled() ) {
		return $html;
	}
	wp_enqueue_script_module( 'wptypia-ab-test-block-goals', plugins_url( 'goals.js', __FILE__ ), array(), (string) filemtime( __DIR__ . '/goals.js' ) );
	return $html . sprintf(
		'<span hidden data-abtest-complete="%s" data-abtest-endpoint="%s"></span>',
		esc_attr( $match[1] ), esc_url( rest_url( 'abtest-block/v1/event' ) )
	);
}
add_filter( 'render_block', 'ab_test_block_goal_marker', 10, 2 );
