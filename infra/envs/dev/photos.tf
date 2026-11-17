module "photos_bucket" {
  source = "../../modules/photos_bucket"

  account_id  = local.account_id
  cors_origin = local.site_origin
}
