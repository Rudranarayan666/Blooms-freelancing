/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  poweredByHeader: false,
  images: {
    loader: 'custom',
    loaderFile: './src/frontend/lib/cloudinary-loader.ts',
  },
}

export default nextConfig
