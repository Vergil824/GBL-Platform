import { Button } from "@/components/ui/button"
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { Check, ChevronsUpDown } from "lucide-react"
import * as React from "react"

const questionTypes = [
  { value: "plain", label: "Free Response" },
  { value: "mcq", label: "Multiple Choice Question" },
]

interface QuestionTypeComboboxProps {
  value: string
  onValueChange: (value: string) => void
}

export function QuestionTypeCombobox({ value, onValueChange }: QuestionTypeComboboxProps) {
    const [open, setOpen] = React.useState(false)
  
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full p-2 font-mono border-2 border-black bg-white hover:bg-white focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 rounded-md justify-between text-left font-normal h-auto data-[state=open]:border-orange-500"
          >
            {value
              ? questionTypes.find((type) => type.value === value)?.label
              : "Select question type..."}
            <ChevronsUpDown className={cn(
              "ml-2 h-4 w-4 shrink-0 opacity-50 transition-transform duration-200",
              open && "rotate-180"
            )} />
          </Button>
        </PopoverTrigger>
        <PopoverContent 
          className="w-[var(--radix-popover-trigger-width)] p-0 border-2 border-black bg-white rounded-md shadow-[4px_4px_0px_#000] animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
          align="start"
          side="bottom"
          sideOffset={2}
        >
          <Command>
            <CommandInput 
              placeholder="Search question type..." 
              className="border-0 focus:ring-0 font-mono text-sm"
            />
            <CommandList>
              <CommandEmpty className="font-mono text-sm text-gray-500 p-4">
                No question type found.
              </CommandEmpty>
              <CommandGroup>
                {questionTypes.map((type) => (
                  <CommandItem
                    key={type.value}
                    value={type.value}
                    onSelect={(currentValue) => {
                      onValueChange(currentValue === value ? "" : currentValue)
                      setOpen(false)
                    }}
                    className="font-mono hover:bg-orange-100 focus:bg-orange-100 data-[selected]:bg-orange-100 cursor-pointer transition-colors duration-150 text-sm"
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4 transition-opacity duration-150",
                        value === type.value ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {type.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    )
  }