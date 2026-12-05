import './globals.css';
import { Manrope } from 'next/font/google';

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata = {
  title: 'КИТ Support AI — демонстрационная система заявок',
  description: 'Учебный прототип автоматизации обработки обращений в техническую поддержку с применением ИИ.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru" className={manrope.variable}>
      <body className={manrope.className}>{children}</body>
    </html>
  );
}
