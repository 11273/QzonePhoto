export function reportFeatureAction(action) {
  window.QzoneAPI?.app
    ?.reportHealth?.({
      event: 'client_feature_action',
      properties: { action }
    })
    ?.catch(() => {})
}
