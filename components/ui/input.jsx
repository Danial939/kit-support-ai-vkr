import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef(({ className, type, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn('ui-input', className)}
    {...props}
  />
));
Input.displayName = 'Input';

export { Input };
