// The WordPress ESLint preset still consumes the JavaScript compiler API.
// Only this lint process needs TypeScript 5. Builds and ttsc use TypeScript 7.
const { registerHooks } = require( 'node:module' );
registerHooks( {
	resolve( specifier, context, nextResolve ) {
		return nextResolve(
			specifier === 'typescript' ? 'typescript-for-eslint' : specifier,
			context
		);
	},
} );

module.exports = require( '@wordpress/scripts/config/.eslintrc.js' );
