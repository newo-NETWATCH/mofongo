# S3 + CloudFront hosting for the web SPA. Its CloudFront URL is the site's one origin: the API
# and photos-bucket CORS origins, the Cognito callback/logout URLs and the matcher's email-link
# base all resolve to local.site_origin, which is this module's URL.
module "web_hosting" {
  source = "../../modules/web_hosting"

  name_prefix = local.name_prefix
}

locals {
  # The deployed site's own origin, no trailing slash, e.g. https://d123.cloudfront.net.
  # Using the module output (not a static var) keeps the origin in one place: deploy once and the
  # API, Cognito, the photos bucket and the matcher all pick up the real URL.
  site_origin = module.web_hosting.url
}
