import { createClient } from '@supabase/supabase-js'

const supabaseUrl = "https://fqwwigzrvnaazzgwymbt.supabase.co"
const supabaseAnonKey = "sb_publishable_QrQCGYCbYa2STG7oeGLjJQ_PqilgoIi"

// Create a single supabase client instance for the app
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
