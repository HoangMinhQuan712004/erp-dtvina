import { createRoot } from 'react-dom/client';
import { PlusIcon, SearchIcon, XIcon } from 'lucide-react';

import { PersonAvatar } from '../../client/components/person-avatar';
import { StatusBadge } from '../../client/components/status-badge';
import { Button, buttonVariants } from '../../client/components/ui/button';
import { Input } from '../../client/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../../client/components/ui/input-group';
import { Tabs, TabsList, TabsTrigger } from '../../client/components/ui/tabs';
import { Toggle } from '../../client/components/ui/toggle';
import '../../client/styles.css';

// A server-free browser fixture for the control shape (owner order 2026-11-21: no pill buttons). Every Button
// variant and size, the field-like controls, and the things that stay round. Open
// /main/tests/fixtures/control-shape.html?preset=compact&dark; tests/playwright/control-shape.test.ts reads it.
const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get('preset') ?? 'default';
if (params.has('dark')) document.documentElement.classList.add('dark');

const variants = [
  'default',
  'secondary',
  'outline',
  'ghost',
  'destructive',
] as const;
const sizes = ['default', 'xs', 'sm', 'lg'] as const;
const iconSizes = ['icon', 'icon-xs', 'icon-sm', 'icon-lg'] as const;

export default function Fixture() {
  return (
    <main className='min-h-svh space-y-6 bg-background p-6 text-foreground'>
      <section className='flex flex-wrap gap-2' aria-label='Buttons'>
        {variants.flatMap((variant) =>
          sizes.map((size) => (
            <Button
              key={`${variant}-${size}`}
              data-testid='control'
              data-case={`button ${variant} ${size}`}
              variant={variant}
              size={size}
            >
              {variant} {size}
            </Button>
          )),
        )}
        {variants.flatMap((variant) =>
          iconSizes.map((size) => (
            <Button
              key={`${variant}-${size}`}
              data-testid='control'
              data-case={`button ${variant} ${size}`}
              variant={variant}
              size={size}
              aria-label={`${variant} ${size}`}
            >
              <PlusIcon />
            </Button>
          )),
        )}
        <a
          href='#link'
          data-testid='control'
          data-case='link styled as a button'
          className={buttonVariants()}
        >
          Link as button
        </a>
        <Button disabled data-testid='disabled-primary'>
          Disabled
        </Button>
        <Button data-testid='enabled-primary'>Enabled</Button>
      </section>
      <section className='grid max-w-md gap-3' aria-label='Fields'>
        <Input
          data-testid='control'
          data-case='input'
          aria-label='Name'
          placeholder='Name'
        />
        <InputGroup data-testid='control' data-case='input group'>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput aria-label='Search' placeholder='Search' />
          <InputGroupAddon align='inline-end'>
            <InputGroupButton
              data-testid='inner'
              data-case='button in an input group'
              size='icon-xs'
              aria-label='Clear'
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <Toggle data-testid='control' data-case='toggle' aria-label='Bold'>
          B
        </Toggle>
        <Tabs defaultValue='a'>
          <TabsList data-testid='control' data-case='segmented tab list'>
            <TabsTrigger
              value='a'
              data-testid='inner'
              data-case='segmented tab'
            >
              One
            </TabsTrigger>
            <TabsTrigger value='b'>Two</TabsTrigger>
          </TabsList>
        </Tabs>
      </section>
      <section className='flex items-center gap-3' aria-label='Round'>
        <StatusBadge tone='success' data-testid='pill'>
          Active
        </StatusBadge>
        <StatusBadge status='approved' data-testid='pill'>
          Approved
        </StatusBadge>
        <span data-testid='avatar'>
          <PersonAvatar id='u1' name='Nguyễn Văn An' />
        </span>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
