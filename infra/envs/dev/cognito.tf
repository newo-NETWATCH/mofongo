module "cognito" {
  source = "../../modules/cognito"

  name_prefix   = local.name_prefix
  domain_prefix = var.cognito_domain_prefix
  # The deployed site plus localhost, so sign-in works from CloudFront and from `npm run dev`.
  callback_urls = ["http://localhost:5173/", "${local.site_origin}/"]
  logout_urls   = ["http://localhost:5173/", "${local.site_origin}/"]
}
