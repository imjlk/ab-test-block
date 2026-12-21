<?php
/**
 * Preview, visitor assignment and variant rendering.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_get_public_query_parameter( $query_key ) {
	if ( ! is_string( $query_key ) || '' === $query_key ) {
		return null;
	}

	// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Public preview query params are read-only and sanitized before compare-only use.
	$query_value = isset( $_GET[ $query_key ] ) ? sanitize_text_field( wp_unslash( $_GET[ $query_key ] ) ) : null;

	return is_string( $query_value ) ? $query_value : null;
}

function ab_test_block_get_sticky_storage_key( $post_id, $block_instance_id, $experiment_id, $sticky_scope ) {
	return 'experiment' === $sticky_scope
		? sprintf(
			'abtest-exp:%s',
			(string) $experiment_id
		)
		: sprintf(
			'abtest:%d:%s',
			(int) $post_id,
			(string) $block_instance_id
		);
}

function ab_test_block_get_sticky_cookie_name( $post_id, $block_instance_id, $experiment_id, $sticky_scope ) {
	if ( 'experiment' === $sticky_scope ) {
		return 'abtest_exp_' . sanitize_key( (string) $experiment_id );
	}

	return sprintf(
		'abtest_%d_%s',
		(int) $post_id,
		sanitize_key( (string) $block_instance_id )
	);
}

function ab_test_block_get_sticky_cookie_ttl_days() {
	return max( 1, (int) apply_filters( 'ab_test_block_sticky_cookie_ttl_days', 30 ) );
}

function ab_test_block_get_sticky_cookie_assignment( $cookie_name, $variant_count ) {
	if ( empty( $cookie_name ) || ! isset( $_COOKIE[ $cookie_name ] ) ) {
		return null;
	}

	return ab_test_block_sanitize_variant_key(
		sanitize_text_field( wp_unslash( $_COOKIE[ $cookie_name ] ) ),
		$variant_count
	);
}

function ab_test_block_pick_weighted_variant( $weights, $variant_count ) {
	$weights = ab_test_block_sanitize_weights( $weights, $variant_count );
	$total   = 0;

	foreach ( ab_test_block_variant_keys( $variant_count ) as $variant_key ) {
		$total += max( 0, (int) ( $weights[ $variant_key ] ?? 0 ) );
	}

	if ( $total <= 0 ) {
		$weights = ab_test_block_get_default_weights( $variant_count );
		foreach ( ab_test_block_variant_keys( $variant_count ) as $variant_key ) {
			$total += max( 0, (int) ( $weights[ $variant_key ] ?? 0 ) );
		}
	}

	$roll   = random_int( 1, max( 1, $total ) );
	$cursor = 0;

	foreach ( ab_test_block_variant_keys( $variant_count ) as $variant_key ) {
		$cursor += max( 0, (int) ( $weights[ $variant_key ] ?? 0 ) );
		if ( $roll <= $cursor ) {
			return $variant_key;
		}
	}

	$variant_keys = ab_test_block_variant_keys( $variant_count );

	return $variant_keys[ count( $variant_keys ) - 1 ];
}

function ab_test_block_resolve_preview_variant( $attributes, $experiment_id, $variant_count ) {
	$variant_keys = ab_test_block_variant_keys( $variant_count );
	$global       = ab_test_block_get_public_query_parameter( 'abtest' ) ?? '';

	if ( '' !== $global ) {
		$parts = explode( ':', $global, 2 );
		if ( 2 === count( $parts ) ) {
			$scoped_experiment_id = sanitize_key( (string) $parts[0] );
			$preview_variant      = ab_test_block_sanitize_variant_key( $parts[1], $variant_count );

			if ( $scoped_experiment_id === $experiment_id && $preview_variant && in_array( $preview_variant, $variant_keys, true ) ) {
				return $preview_variant;
			}
		}
	}

	$preview_query_key = isset( $attributes['previewQueryKey'] ) ? (string) $attributes['previewQueryKey'] : '';
	$preview_query_value = ab_test_block_get_public_query_parameter( $preview_query_key );

	if ( '' === $preview_query_key || null === $preview_query_value ) {
		return null;
	}

	$preview_variant = ab_test_block_sanitize_variant_key(
		$preview_query_value,
		$variant_count
	);

	return ( $preview_variant && in_array( $preview_variant, $variant_keys, true ) ) ? $preview_variant : null;
}

/**
 * Audience conditions are experiment filters, never access controls. Store the
 * campaign settings only. Do not persist a visitor's user ID, URL or referrer.
 */
function ab_test_block_in_audience( $config, $page = null ) {
	$device = $config['deviceTarget'] ?? 'all';
	$login  = $config['loginTarget'] ?? 'all';
	if ( 'all' !== $device && ( 'mobile' === $device ) !== wp_is_mobile() ) {
		return false;
	}
	if ( 'all' !== $login ) {
		// Public REST requests have no editor nonce. Check only the signed
		// login cookie for the cohort without changing the REST user.
		$member = is_user_logged_in() || ( null !== $page && wp_validate_auth_cookie( '', 'logged_in' ) );
		if ( ( 'member' === $login ) !== (bool) $member ) {
			return false;
		}
	}
	if ( '' !== ( $config['utmSource'] ?? '' ) ) {
		$source = null === $page ? ab_test_block_get_public_query_parameter( 'utm_source' ) : ( $page['utmSource'] ?? '' );
		if ( strtolower( (string) $source ) !== $config['utmSource'] ) {
			return false;
		}
	}
	if ( '' !== ( $config['referrerHost'] ?? '' ) ) {
		$host = null === $page
			? wp_parse_url( wp_get_raw_referer() ?: '', PHP_URL_HOST )
			: ( $page['referrerHost'] ?? '' );
		if ( strtolower( (string) $host ) !== $config['referrerHost'] ) {
			return false;
		}
	}
	return true;
}

function ab_test_block_resolve_front_assignment( $attributes, $post_id, $winner_data, $preview_override = null ) {
	// Multiple placements of a shared experiment can render before the browser
	// has received its first assignment cookie.
	static $shared = array();
	$variant_count    = (int) $attributes['variantCount'];
	$experiment_id    = (string) $attributes['experimentId'];
	$sticky_scope     = (string) $attributes['stickyScope'];
	$sticky_cookie    = ab_test_block_get_sticky_cookie_name(
		$post_id,
		(string) $attributes['blockInstanceId'],
		$experiment_id,
		$sticky_scope
	);
	$preview_variant  = $preview_override ?? ab_test_block_resolve_preview_variant( $attributes, $experiment_id, $variant_count );
	$winner_status    = is_array( $winner_data ) ? (string) ( $winner_data['status'] ?? 'no-winner' ) : 'no-winner';
	$winner_variant   = is_array( $winner_data ) ? ab_test_block_sanitize_variant_key( $winner_data['winner'] ?? null, $variant_count ) : null;
	$manual_winner    = ab_test_block_sanitize_variant_key( $attributes['manualWinner'] ?? null, $variant_count );
	$sticky_variant   = ! empty( $attributes['stickyAssignment'] )
		? ab_test_block_get_sticky_cookie_assignment( $sticky_cookie, $variant_count )
		: null;

	if ( $preview_variant ) {
		return array(
			'preview' => true,
			'source'  => 'query-preview',
			'variant' => $preview_variant,
		);
	}

	if ( isset( $attributes['inAudience'] ) && ! $attributes['inAudience'] ) {
		return array( 'preview' => false, 'source' => 'weighted-random', 'variant' => 'a' );
	}
	$status = ab_test_block_run_status( $attributes );
	if ( 'running' !== $status ) {
		$fixed = 'ended' === $status ? ab_test_block_saved_choice( $attributes, $winner_data ) : null;
		return array(
			'preview' => false,
			'source'  => $fixed ? ( 'manual' === $attributes['winnerMode'] ? 'manual-winner' : 'locked-winner' ) : 'weighted-random',
			'variant' => $fixed ?: 'a',
		);
	}

	if ( 'automatic' === $attributes['winnerMode'] && ! empty( $attributes['lockWinnerAfterSelection'] ) && ( $winner_data['metric'] ?? 'ctr' ) === ( $attributes['automaticMetric'] ?? 'ctr' ) && 'winner-locked' === $winner_status && $winner_variant ) {
		return array(
			'preview' => false,
			'source'  => 'locked-winner',
			'variant' => $winner_variant,
		);
	}

	if ( 'manual' === (string) $attributes['winnerMode'] && $manual_winner ) {
		return array(
			'preview' => false,
			'source'  => 'manual-winner',
			'variant' => $manual_winner,
		);
	}

	// A candidate is a recommendation. Continue the assigned split until locked.
	if ( $sticky_variant ) {
		return array(
			'preview' => false,
			'source'  => 'sticky',
			'variant' => $sticky_variant,
		);
	}

	$remember = 'experiment' === $sticky_scope && ! empty( $attributes['stickyAssignment'] );
	$slot     = get_current_blog_id() . ':' . $experiment_id . ':' . $variant_count;
	$variant  = $remember && isset( $shared[ $slot ] )
		? $shared[ $slot ]
		: ab_test_block_pick_weighted_variant( $attributes['weights'] ?? null, $variant_count );
	if ( $remember ) {
		$shared[ $slot ] = $variant;
	}

	return array(
		'preview' => false,
		'source'  => 'weighted-random',
		'variant' => $variant,
	);
}

function ab_test_block_format_runtime_label( $experiment_id, $variant_key, $source ) {
	$source_label = __( 'traffic split', 'wptypia-ab-test-block' );

	switch ( (string) $source ) {
		case 'query-preview':
			$source_label = __( 'preview override', 'wptypia-ab-test-block' );
			break;
		case 'locked-winner':
			$source_label = __( 'locked winner', 'wptypia-ab-test-block' );
			break;
		case 'manual-winner':
			$source_label = __( 'manual winner', 'wptypia-ab-test-block' );
			break;
		case 'automatic-winner':
			$source_label = __( 'automatic winner', 'wptypia-ab-test-block' );
			break;
		case 'sticky':
			$source_label = __( 'sticky assignment', 'wptypia-ab-test-block' );
			break;
	}

	return sprintf(
		/* translators: 1: experiment ID, 2: variant letter, 3: how this version was selected. */
		__( '%1$s: Variant %2$s (%3$s)', 'wptypia-ab-test-block' ),
		(string) $experiment_id,
		strtoupper( (string) $variant_key ),
		$source_label
	);
}

/**
 * Use WP_Block instances to retain the query loop's post context and metadata
 * defaults. Core omits the default variantKey ("a") from serialized comments.
 */
function ab_test_block_render_variants( $block, $config, $requested ) {
	$variants = array();
	foreach ( $block->inner_blocks as $child ) {
		if ( 'abtest-block/variant' !== $child->name ) {
			continue;
		}
		$key = ab_test_block_sanitize_variant_key( $child->attributes['variantKey'] ?? 'a', $config['variantCount'] );
		if ( $key && ! isset( $variants[ $key ] ) ) {
			$variants[ $key ] = $child;
		}
	}

	if ( ! $variants ) {
		return array( '', null, __( 'No renderable variants were found for this experiment block.', 'wptypia-ab-test-block' ) );
	}

	$active = isset( $variants[ $requested ] ) ? $requested : array_key_first( $variants );
	$error  = '';
	if ( $requested !== $active ) {
		$error = sprintf(
			/* translators: 1: requested variant letter, 2: available variant letter. */
			__( 'Requested Variant %1$s could not be rendered. Showing Variant %2$s instead.', 'wptypia-ab-test-block' ),
			strtoupper( $requested ),
			strtoupper( $active )
		);
	}
	if ( 'dom-prune' === $config['frontRenderMode'] ) {
		return array( $variants[ $active ]->render(), $active, $error );
	}

	$html = '';
	foreach ( $variants as $key => $variant ) {
		$tags = new WP_HTML_Tag_Processor( $variant->render() );
		if ( $tags->next_tag() ) {
			$tags->set_attribute( 'data-abtest-active', $key === $active ? 'true' : 'false' );
			if ( $key !== $active ) {
				$tags->set_attribute( 'hidden', true );
			}
		}
		$html .= $tags->get_updated_html();
	}

	return array( $html, $active, $error );
}

/** Keep personalized singular pages out of shared HTTP caches. */
function ab_test_block_prevent_shared_cache() {
	if ( is_singular() && has_block( 'abtest-block/test' ) ) {
		foreach ( ab_test_block_post_runs( get_queried_object() ) as $run ) {
			if ( 'cache' !== $run['frontRenderMode'] ) {
				nocache_headers();
				return;
			}
		}
	}
}
add_action( 'template_redirect', 'ab_test_block_prevent_shared_cache' );

function ab_test_block_prepare_render( $block, $attributes ) {
	$config   = ab_test_block_sanitize_experiment_attributes( $attributes );
	$post_id  = (int) ( $block->context['postId'] ?? get_the_ID() );
	$instance = $config['blockInstanceId'];
	$test_id  = $config['experimentId'];
	$count    = $config['variantCount'];
	$days     = $config['evaluationWindowDays'];
	if ( 'cache' === $config['frontRenderMode'] && $post_id > 0 && ! is_preview() && ! is_feed() && ! wp_is_serving_rest_request() ) {
		return ab_test_block_cache_shell( $block, $config, $post_id );
	}
	$state    = ab_test_block_get_winner_state( $post_id, $instance, $count, $days );
	$config['inAudience'] = ab_test_block_in_audience( $config );
	$enabled  = $config['inAudience'] && 'running' === ab_test_block_run_status( $config ) && ab_test_block_is_tracking_enabled() && $post_id > 0 && ! is_preview() && ! is_feed()
		&& ! wp_is_serving_rest_request() && is_post_publicly_viewable( $post_id );

	if ( ! $enabled ) {
		$config['stickyAssignment'] = false;
	}
	$assignment = ab_test_block_resolve_front_assignment( $config, $post_id, $state );
	list( $html, $active, $error ) = ab_test_block_render_variants( $block, $config, $assignment['variant'] );
	$preview = $assignment['preview'] || is_preview();
	$track   = $enabled && ! $preview && $active && '' !== $html && ! $error;

	// Only send the decision to visitors, never the private report or editor label.
	if ( ( ! $config['inAudience'] || 'running' !== ab_test_block_run_status( $config ) ) && ! $preview ) {
		$config['showRuntimeLabel'] = false;
	}
	unset( $config['inAudience'], $config['utmSource'], $config['referrerHost'], $config['deviceTarget'], $config['loginTarget'], $config['productId'], $config['experimentLabel'], $config['shareStats'], $config['startUTC'], $config['endUTC'], $state['variants'] );
	$context = array_merge(
		$config,
		array(
			'postId'           => $post_id,
			'isPreview'        => $preview,
			'resolvedVariant'  => $active ?? $assignment['variant'],
			'resolvedSource'   => $assignment['source'],
			'winnerEvaluation' => ab_test_block_prepare_winner_state_for_context( $state, $count, $days ),
			'eventUrl'         => rest_url( 'abtest-block/v1/event' ),
			'initialError'     => $error,
		)
	);

	foreach ( array( 'trackImpressions', 'trackClicks', 'stickyAssignment', 'emitBrowserEvents', 'emitDataLayer', 'emitClarityHook', 'emitKexpLayer' ) as $key ) {
		$context[ $key ] = $track && $config[ $key ];
	}
	if ( $context['stickyAssignment'] ) {
		$context['stickyCookieName']    = ab_test_block_get_sticky_cookie_name( $post_id, $instance, $test_id, $config['stickyScope'] );
		$context['stickyCookieTtlDays'] = ab_test_block_get_sticky_cookie_ttl_days();
		$context['stickyStorageKey']    = ab_test_block_get_sticky_storage_key( $post_id, $instance, $test_id, $config['stickyScope'] );
	}
	if ( $context['trackClicks'] || $context['trackImpressions'] ) {
		$context['publicWriteToken'] = ab_test_block_create_public_write_token( $post_id, $instance, $test_id, $active );
	}

	return array( $context, $html );
}
