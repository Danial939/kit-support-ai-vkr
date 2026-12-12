import './globals.css';

export const metadata = {
  title: 'КИТ Support AI — демонстрационная система заявок',
  description: 'Учебный прототип автоматизации обработки обращений в техническую поддержку с применением ИИ.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
